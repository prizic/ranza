import { randomUUID } from "node:crypto";
import type { TenantClient } from "@ranza/db";
import {
  FilesInputError,
  MAX_OBJECT_BYTES,
  ObjectNotFoundError,
  ObjectTooLargeError,
  StoreMismatchError,
  type ObjectStore,
  type StorageDriver,
} from "./contracts";
import { sha256Hex } from "./integrity";

/**
 * What a file is, as the host sees it after it is stored. Never the bytes.
 */
export interface StoredFile {
  id: string;
  organizationId: string;
  scopeId: string | null;
  purpose: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  sha256: string;
  uploadedBy: string | null;
  retentionUntil: Date | null;
  createdAt: Date;
}

/** The surface a request transaction needs: queries, and the one that sets context. */
export interface FilesClient extends TenantClient {
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
}

export interface UploadRequest {
  organizationId: string;
  /** A place inside the Organization, or null when the file is the whole Organization's. */
  scopeId: string | null;
  /** What the file is for: lower case and underscores. The host maps it to a permission. */
  purpose: string;
  filename: string;
  contentType: string;
  body: Uint8Array;
  /** Types this purpose accepts. Anything else is refused before the store is touched. */
  allowedContentTypes: readonly string[];
  /** Narrower than the 50 MiB every store holds. */
  maxBytes?: number;
  /** When the retention sweep may remove the bytes. Null or absent: kept. */
  retentionUntil?: Date | null;
}

interface ObjectRow {
  id: string;
  organization_id: string;
  scope_id: string | null;
  purpose: string;
  storage_driver: StorageDriver;
  bucket: string;
  object_key: string;
  filename: string;
  content_type: string;
  size_bytes: string | number | bigint;
  sha256: string;
  uploaded_by: string | null;
  retention_until: Date | null;
  created_at: Date;
}

const PURPOSE = /^[a-z][a-z0-9_]*$/;
const CONTENT_TYPE = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/;

/**
 * A name a person can read back and a disk can hold. The directory part is
 * dropped (a browser may send a whole path), control characters and the
 * separators are removed, and what is left is bounded to what the database
 * accepts. A name that is nothing after that is refused rather than invented.
 */
export function cleanFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/\p{Cc}/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 255);
  if (cleaned === "" || cleaned === "." || cleaned === "..") {
    throw new FilesInputError("a file has a name");
  }
  return cleaned;
}

function toStoredFile(row: ObjectRow): StoredFile {
  return {
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    purpose: row.purpose,
    filename: row.filename,
    contentType: row.content_type,
    sizeBytes: Number(row.size_bytes),
    sha256: row.sha256,
    uploadedBy: row.uploaded_by,
    retentionUntil: row.retention_until,
    createdAt: row.created_at,
  };
}

const SELECT_COLUMNS = `id, organization_id, scope_id, purpose, storage_driver, bucket,
  object_key, filename, content_type, size_bytes, sha256, uploaded_by,
  retention_until, created_at`;

/**
 * Stores files and finds them again, for a host.
 *
 * Every method that touches the database takes the transaction its caller owns
 * and has opened under a request context, so the policies on `files.objects`
 * decide what is reachable. This service never asks whether somebody may have
 * a file: it cannot know what the file is for. The host does, by having read
 * the row of its own that names the file (an attachment, an export, a logo)
 * under that same transaction before it asks for the bytes.
 */
export function createFileService(deps: { store: ObjectStore }) {
  const { store } = deps;

  function keyFor(organizationId: string, purpose: string, id: string): string {
    return `${organizationId}/${purpose}/${id}`;
  }

  async function logAccess(
    tx: FilesClient,
    organizationId: string,
    objectId: string,
    action: "upload" | "download" | "delete",
  ): Promise<void> {
    await tx.$executeRawUnsafe(
      `insert into files.access_logs (organization_id, object_id, action)
       values ($1::uuid, $2::uuid, $3)`,
      organizationId,
      objectId,
      action,
    );
  }

  async function rowOf(
    tx: FilesClient,
    objectId: string,
  ): Promise<ObjectRow | null> {
    const rows = await tx.$queryRawUnsafe<ObjectRow[]>(
      `select ${SELECT_COLUMNS} from files.objects
        where id = $1::uuid and deleted_at is null`,
      objectId,
    );
    return rows[0] ?? null;
  }

  function assertSameStore(row: ObjectRow): void {
    if (row.storage_driver !== store.driver || row.bucket !== store.bucket) {
      throw new StoreMismatchError(
        `this file is in ${row.storage_driver}:${row.bucket} and the store configured here is ${store.driver}:${store.bucket}`,
      );
    }
  }

  return {
    /**
     * Checks, stores the bytes, then records that they are stored. If the
     * record cannot be written the bytes are taken out again, so a refused
     * insert does not leave a file nothing points at. The reverse order has a
     * worse failure: a row that names bytes that are not there.
     */
    async uploadWithin(
      tx: FilesClient,
      request: UploadRequest,
      options: { as?: "request" | "worker" } = {},
    ): Promise<StoredFile> {
      if (!PURPOSE.test(request.purpose) || request.purpose.length > 80) {
        throw new FilesInputError("a purpose is lower case and underscores");
      }
      const contentType = request.contentType.trim().toLowerCase();
      if (!CONTENT_TYPE.test(contentType)) {
        throw new FilesInputError("a content type is type/subtype");
      }
      if (!request.allowedContentTypes.includes(contentType)) {
        throw new FilesInputError(
          `a ${request.purpose} file cannot be ${contentType}`,
        );
      }
      const limit = Math.min(
        request.maxBytes ?? MAX_OBJECT_BYTES,
        MAX_OBJECT_BYTES,
      );
      if (request.body.byteLength === 0) {
        throw new FilesInputError("a file has something in it");
      }
      if (request.body.byteLength > limit) {
        throw new ObjectTooLargeError(limit);
      }

      const id = randomUUID();
      const filename = cleanFilename(request.filename);
      const sha256 = sha256Hex(request.body);
      const key = keyFor(request.organizationId, request.purpose, id);

      await store.put({ key, body: request.body, contentType, sha256 });
      const asWorker = options.as === "worker";
      try {
        if (asWorker) {
          // A job holds no grant on the table: it registers through the one
          // function that writes into its own Organization and logs the upload.
          await tx.$executeRawUnsafe(
            `select files.worker_register_object(
               $1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9::bigint, $10,
               $11::timestamptz)`,
            id,
            request.scopeId,
            request.purpose,
            store.driver,
            store.bucket,
            key,
            filename,
            contentType,
            request.body.byteLength,
            sha256,
            request.retentionUntil ?? null,
          );
        } else {
          await tx.$executeRawUnsafe(
            `insert into files.objects
               (id, organization_id, scope_id, purpose, storage_driver, bucket,
                object_key, filename, content_type, size_bytes, sha256, retention_until)
             values ($1::uuid, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9,
                     $10::bigint, $11, $12::timestamptz)`,
            id,
            request.organizationId,
            request.scopeId,
            request.purpose,
            store.driver,
            store.bucket,
            key,
            filename,
            contentType,
            request.body.byteLength,
            sha256,
            request.retentionUntil ?? null,
          );
          await logAccess(tx, request.organizationId, id, "upload");
        }
      } catch (error) {
        await store.delete(key).catch(() => undefined);
        throw error;
      }

      if (asWorker) {
        return {
          id,
          organizationId: request.organizationId,
          scopeId: request.scopeId,
          purpose: request.purpose,
          filename,
          contentType,
          sizeBytes: request.body.byteLength,
          sha256,
          uploadedBy: null,
          retentionUntil: request.retentionUntil ?? null,
          createdAt: new Date(),
        };
      }
      const row = await rowOf(tx, id);
      if (!row)
        throw new ObjectNotFoundError("the stored file cannot be read back");
      return toStoredFile(row);
    },

    /**
     * Takes the bytes of a file out of the store, for a caller whose own work
     * failed after `uploadWithin` succeeded. The caller's error rolls the
     * transaction back and the row with it; this is what stops the bytes
     * outliving it. Best effort by design: an error here must not hide the one
     * that brought the caller here, so it is swallowed, and a leftover object
     * with no row is unreachable and holds nothing a person can ask for.
     */
    async abandon(file: StoredFile): Promise<void> {
      await store
        .delete(keyFor(file.organizationId, file.purpose, file.id))
        .catch(() => undefined);
    },

    /** What is known of a file, without its bytes. Null when it is not there or not reachable. */
    async describeWithin(
      tx: FilesClient,
      objectId: string,
    ): Promise<StoredFile | null> {
      const row = await rowOf(tx, objectId);
      return row ? toStoredFile(row) : null;
    },

    /**
     * The bytes, checked against the hash and size the row recorded. The row is
     * read under the caller's policies, so a file the acting user cannot reach
     * is NotFound and indistinguishable from one that is not there.
     *
     * `log: false` is for reads nobody should be asked to remember: a Portal
     * drawing an Organization's logo on every page.
     */
    async downloadWithin(
      tx: FilesClient,
      objectId: string,
      options: { log?: boolean } = {},
    ): Promise<{ file: StoredFile; body: Uint8Array }> {
      const row = await rowOf(tx, objectId);
      if (!row) throw new ObjectNotFoundError("no such file");
      assertSameStore(row);

      const body = await store.get(row.object_key, {
        sha256: row.sha256,
        maxBytes: Number(row.size_bytes),
      });
      if (body.byteLength !== Number(row.size_bytes)) {
        throw new FilesInputError(
          "the stored file is not the size that was recorded",
        );
      }
      if (options.log !== false) {
        await logAccess(tx, row.organization_id, row.id, "download");
      }
      return { file: toStoredFile(row), body };
    },

    /**
     * Marks a file deleted and removes its bytes. The mark is made first, in the
     * caller's transaction, and the bytes go second: if the store refuses, the
     * error rolls the mark back, and nothing is half-deleted.
     */
    async deleteWithin(tx: FilesClient, objectId: string): Promise<void> {
      const row = await rowOf(tx, objectId);
      if (!row) throw new ObjectNotFoundError("no such file");
      assertSameStore(row);
      await tx.$executeRawUnsafe(
        `update files.objects set deleted_at = now() where id = $1::uuid`,
        objectId,
      );
      await logAccess(tx, row.organization_id, row.id, "delete");
      await store.delete(row.object_key);
    },
  };
}

export type FileService = ReturnType<typeof createFileService>;

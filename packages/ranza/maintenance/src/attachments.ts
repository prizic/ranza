import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import {
  FilesInputError,
  ObjectNotFoundError,
  ObjectTooLargeError,
} from "@ranza/platform-files";
import {
  ATTACHMENT_CAPTION,
  ATTACHMENT_CONTENT_TYPES,
  ATTACHMENT_MAX_BYTES,
  ATTACHMENT_PURPOSE,
  AttachmentsUnavailableError,
  MAINTENANCE_CAPABILITY,
  MaintenanceInputError,
  MaintenanceRefusedError,
  type AttachmentContentType,
  type AttachmentFile,
  type AttachmentUpload,
  type RequestAttachment,
} from "./contracts";
import type { MaintenanceDeps, WriteClient } from "./ports";
import { INSUFFICIENT_PRIVILEGE, raised, refusal } from "./refusals";

/**
 * Photographs and PDFs on a work order (RANZ-33, ADR 0074).
 *
 * The bytes are in the object store and the work order's own table says which
 * request they belong to. Nothing here decides who may attach or read: the
 * policies on `maintenance_attachments` do (maintenance.report or
 * maintenance.manage, at a Property whose maintenance is on), and a file the
 * acting Staff Member cannot reach is `files.objects` returning no row.
 *
 * A browser's word for what it sent is not believed. The bytes are read for
 * their own signature, and the type that is stored is the one they have: a PDF
 * renamed `.png` is refused, not stored as a picture.
 */

const CAPTION_MAX = ATTACHMENT_CAPTION.max;

function startsWith(bytes: Uint8Array, signature: readonly number[]): boolean {
  return signature.every((byte, index) => bytes[index] === byte);
}

function ascii(bytes: Uint8Array, start: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

/** What the bytes are, from their own first bytes. Null for anything not on the list. */
export function sniffAttachmentType(
  bytes: Uint8Array,
): AttachmentContentType | null {
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") {
    return "image/webp";
  }
  if (ascii(bytes, 0, 5) === "%PDF-") return "application/pdf";
  return null;
}

interface AttachmentRow {
  attachmentId: string;
  fileId: string;
  filename: string;
  contentType: AttachmentContentType;
  sizeBytes: string | number | bigint;
  caption: string | null;
  uploadedBy: string;
  uploaderEmail: string | null;
  createdAt: Date;
}

interface RequestScope {
  organizationId: string;
  propertyId: string;
  /** Whether the policies on `maintenance_attachments` would admit this insert. */
  mayAttach: boolean;
}

export function createAttachmentCommands(deps: MaintenanceDeps) {
  const files = deps.files;

  function available() {
    if (!files) throw new AttachmentsUnavailableError();
    return files;
  }

  /** Which request, and where: read under the actor's policies, so out of reach is no request. */
  async function scopeOf(
    tx: WriteClient,
    requestId: string,
  ): Promise<RequestScope | null> {
    const rows = await tx.$queryRaw<RequestScope[]>`
      select request.organization_id as "organizationId",
             request.property_id     as "propertyId",
             (app.can_use_capability(
                request.property_id,
                ${MAINTENANCE_CAPABILITY.moduleKey},
                ${MAINTENANCE_CAPABILITY.capabilityKey})
              and (app.has_organization_permission(
                     request.organization_id, 'maintenance.report')
                   or app.has_organization_permission(
                     request.organization_id, 'maintenance.manage')))
                                   as "mayAttach"
        from public.maintenance_requests as request
       where request.id = ${requestId}::uuid`;
    return rows[0] ?? null;
  }

  /** Whether this deployment stores files at all. The screen hides the control when it does not. */
  function attachmentsAvailable(): boolean {
    return files !== undefined;
  }

  async function attachmentsOf(
    userId: string,
    requestId: string,
  ): Promise<RequestAttachment[]> {
    const rows = await withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<AttachmentRow[]>`
          select attachment.id          as "attachmentId",
                 attachment.file_object_id as "fileId",
                 file.filename,
                 file.content_type      as "contentType",
                 file.size_bytes        as "sizeBytes",
                 attachment.caption,
                 attachment.uploaded_by as "uploadedBy",
                 uploader.email         as "uploaderEmail",
                 attachment.created_at  as "createdAt"
            from public.maintenance_attachments as attachment
            join files.objects as file
              on file.id = attachment.file_object_id
             and file.deleted_at is null
            left join public.users as uploader
              on uploader.id = attachment.uploaded_by
           where attachment.maintenance_request_id = ${requestId}::uuid
           order by attachment.created_at, attachment.id`,
    );
    return rows.map((row) => ({
      attachmentId: row.attachmentId,
      filename: row.filename,
      contentType: row.contentType,
      sizeBytes: Number(row.sizeBytes),
      caption: row.caption,
      uploadedBy: { userId: row.uploadedBy, email: row.uploaderEmail },
      createdAt: row.createdAt,
    }));
  }

  async function attach(
    userId: string,
    requestId: string,
    upload: AttachmentUpload,
  ): Promise<{ attachmentId: string }> {
    const service = available();
    const caption = upload.caption?.trim() || null;
    if (caption !== null && caption.length > CAPTION_MAX) {
      throw new MaintenanceInputError(
        `a caption is at most ${CAPTION_MAX} characters`,
      );
    }
    if (upload.body.byteLength === 0) {
      throw new MaintenanceInputError("a file has something in it");
    }
    if (upload.body.byteLength > ATTACHMENT_MAX_BYTES) {
      throw new MaintenanceInputError("a file is at most 10 MB");
    }
    const sniffed = sniffAttachmentType(upload.body);
    if (sniffed === null) {
      throw new MaintenanceInputError("a file is a photograph or a PDF");
    }
    if (sniffed !== upload.contentType.trim().toLowerCase()) {
      throw new MaintenanceInputError("a file is not the type it says it is");
    }

    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const scope = await scopeOf(tx, requestId);
      // Asked before a byte is stored: a refusal that came from the insert
      // below would have made the store write and then take it back.
      if (!scope?.mayAttach) throw new MaintenanceRefusedError();

      let stored;
      try {
        stored = await service.uploadWithin(tx, {
          organizationId: scope.organizationId,
          scopeId: scope.propertyId,
          purpose: ATTACHMENT_PURPOSE,
          filename: upload.filename,
          contentType: sniffed,
          body: upload.body,
          allowedContentTypes: ATTACHMENT_CONTENT_TYPES,
          maxBytes: ATTACHMENT_MAX_BYTES,
        });
      } catch (error) {
        if (error instanceof ObjectTooLargeError) {
          throw new MaintenanceInputError("a file is at most 10 MB");
        }
        if (error instanceof FilesInputError) {
          throw new MaintenanceInputError(error.message);
        }
        if (raised(error, INSUFFICIENT_PRIVILEGE)) {
          throw new MaintenanceRefusedError({ cause: error });
        }
        throw error;
      }

      try {
        const attached = await tx.$queryRaw<{ attachmentId: string }[]>`
          insert into public.maintenance_attachments
            (organization_id, property_id, maintenance_request_id,
             file_object_id, caption)
          values (${scope.organizationId}::uuid, ${scope.propertyId}::uuid,
                  ${requestId}::uuid, ${stored.id}::uuid, ${caption})
          returning id as "attachmentId"`;
        const attachmentId = attached[0]?.attachmentId;
        if (!attachmentId) throw new MaintenanceRefusedError();

        await recordWithin(tx, {
          organizationId: scope.organizationId,
          locationId: scope.propertyId,
          actorId: userId,
          action: "maintenance_request.attachment_added",
          subjectType: "maintenance_request",
          subjectId: requestId,
          context: {
            attachmentId,
            contentType: stored.contentType,
            sizeBytes: stored.sizeBytes,
          },
        });
        return { attachmentId };
      } catch (error) {
        await service.abandon(stored);
        throw error instanceof MaintenanceRefusedError ? error : refusal(error);
      }
    });
  }

  /**
   * The bytes of one attachment, for the person who may see the work order. The
   * attachment row is read first, under their policies, so a file they may not
   * see is `null` and indistinguishable from one that is not there.
   */
  async function readAttachment(
    userId: string,
    attachmentId: string,
  ): Promise<AttachmentFile | null> {
    const service = available();
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.$queryRaw<{ fileId: string }[]>`
        select attachment.file_object_id as "fileId"
          from public.maintenance_attachments as attachment
         where attachment.id = ${attachmentId}::uuid`;
      const fileId = rows[0]?.fileId;
      if (!fileId) return null;
      try {
        const { file, body } = await service.downloadWithin(tx, fileId);
        return {
          filename: file.filename,
          contentType: file.contentType as AttachmentContentType,
          sizeBytes: file.sizeBytes,
          body,
        };
      } catch (error) {
        if (error instanceof ObjectNotFoundError) return null;
        throw error;
      }
    });
  }

  return { attachmentsAvailable, attachmentsOf, attach, readAttachment };
}

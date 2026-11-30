/**
 * Stored files against a real database (ADR 0074, FL-S1-*).
 *
 * The pgTAP suite proves each policy, trigger and grant one statement at a
 * time. This proves the paths they sit on, as the host composes them: a request
 * on `ranza_app` and a job on `ranza_worker`, each talking to a store, with the
 * bytes and the record agreeing at every step.
 *
 * The store is the in-memory one, so what is asserted is what the database and
 * the modules do with it. The S3 store has its own suite
 * (tests/unit/platform-files-live-s3.test.ts) against a server that speaks S3.
 *
 * `files.objects` is never deleted from, so a run cannot clean up after itself;
 * every id is minted per run.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";
import { createBrandingModule } from "../../packages/ranza/branding/src";
import {
  createDataExportModule,
  createExportRunner,
} from "../../packages/ranza/data-export/src";
import {
  MaintenanceInputError,
  MaintenanceRefusedError,
  createMaintenanceModule,
} from "../../packages/ranza/maintenance/src";
import {
  StoreMismatchError,
  createFileService,
  createMemoryObjectStore,
  createRetentionSweeper,
  sha256Hex,
} from "../../packages/platform/files/src";
import { png } from "../unit/branding-images";

const SHIPPED_SCOPE = "00000000-0000-0000-0000-000000000000";
const TAG = randomUUID().slice(0, 8);

const app = createPrismaClient(process.env.DATABASE_URL!);
const worker = createPrismaClient(process.env.WORKER_DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);

const store = createMemoryObjectStore("it");
const files = createFileService({ store });
const maintenance = createMaintenanceModule({ db: app, files });
const maintenanceWithoutStore = createMaintenanceModule({ db: app });
const exportsModule = createDataExportModule({ db: app, files });
const runner = createExportRunner({ db: worker, files });
const branding = createBrandingModule({ db: app, files });
const sweeper = createRetentionSweeper({ db: worker, store });

const ORG = randomUUID();
const OTHER_ORG = randomUUID();
const P1 = randomUUID();
const P2 = randomUUID();
const OTHER_P = randomUUID();
const UNIT_P1 = randomUUID();
const RESIDENT_STAY = randomUUID();
const RESIDENT_UNIT = randomUUID();

const OWNER = randomUUID();
const SCOPED = randomUUID();
const NO_PERMISSION = randomUUID();
const OTHER_OWNER = randomUUID();
const RESIDENT = randomUUID();

const jpegBytes = Uint8Array.from([
  0xff,
  0xd8,
  0xff,
  0xe0,
  ...new Array(200).fill(7),
]);
const pdfBytes = new TextEncoder().encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n");

async function sql(query: string, ...values: unknown[]): Promise<void> {
  await owner.$executeRawUnsafe(query, ...values);
}
async function row<T>(query: string, ...values: unknown[]): Promise<T> {
  const [found] = await owner.$queryRawUnsafe<T[]>(query, ...values);
  return found as T;
}

let requestP1: string;

beforeAll(async () => {
  for (const [index, id] of [
    OWNER,
    SCOPED,
    NO_PERMISSION,
    OTHER_OWNER,
    RESIDENT,
  ].entries()) {
    await sql(
      `insert into public.users (id, email) values ($1::uuid, $2)`,
      id,
      `files-int-${TAG}-${index}@example.test`,
    );
  }
  await sql(
    `insert into public.organizations (id, name, status) values
       ($1::uuid, $3, 'active'), ($2::uuid, $4, 'active')`,
    ORG,
    OTHER_ORG,
    `Files Integration ${TAG}`,
    `Files Integration Elsewhere ${TAG}`,
  );
  await sql(
    `insert into public.subscriptions (organization_id, status)
     values ($1::uuid, 'active'), ($2::uuid, 'active')`,
    ORG,
    OTHER_ORG,
  );
  await sql(
    `insert into public.entitlements (organization_id, module_key) values
       ($1::uuid, 'platform_core'), ($1::uuid, 'front_office'), ($1::uuid, 'maintenance'),
       ($2::uuid, 'platform_core'), ($2::uuid, 'front_office'), ($2::uuid, 'maintenance')`,
    ORG,
    OTHER_ORG,
  );
  await sql(
    `insert into public.properties (id, organization_id, name) values
       ($1::uuid, $4::uuid, 'Files P1'), ($2::uuid, $4::uuid, 'Files P2'),
       ($3::uuid, $5::uuid, 'Files Other')`,
    P1,
    P2,
    OTHER_P,
    ORG,
    OTHER_ORG,
  );
  await sql(
    `insert into public.property_capabilities
       (property_id, organization_id, capability_key, enabled)
     values ($1::uuid, $3::uuid, 'maintenance', true),
            ($1::uuid, $3::uuid, 'portal_stay_overview', true),
            ($1::uuid, $3::uuid, 'configuration', true),
            ($1::uuid, $3::uuid, 'front_desk', true),
            ($2::uuid, $3::uuid, 'maintenance', true)`,
    P1,
    P2,
    ORG,
  );
  await sql(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions) values
       ($1::uuid, 'files_reporter', $1::uuid, 'Files reporter', array['maintenance.report']),
       ($1::uuid, 'files_nothing', $1::uuid, 'Files nothing', array[]::text[])`,
    ORG,
  );
  await sql(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1::uuid, $3::uuid, 'owner', $5::uuid, 'organization_wide'),
       ($1::uuid, $4::uuid, 'files_reporter', $1::uuid, 'assigned_properties'),
       ($1::uuid, $6::uuid, 'files_nothing', $1::uuid, 'organization_wide'),
       ($2::uuid, $7::uuid, 'owner', $5::uuid, 'organization_wide')`,
    ORG,
    OTHER_ORG,
    OWNER,
    SCOPED,
    SHIPPED_SCOPE,
    NO_PERMISSION,
    OTHER_OWNER,
  );
  await sql(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     values ($1::uuid, $2::uuid, $3::uuid)`,
    P1,
    ORG,
    SCOPED,
  );
  await sql(
    `insert into public.accommodation_units (id, property_id, organization_id, name, unit_type, capacity)
     values ($1::uuid, $3::uuid, $4::uuid, 'FIT-101', 'room', 2),
            ($2::uuid, $3::uuid, $4::uuid, 'FIT-102', 'room', 2)`,
    UNIT_P1,
    RESIDENT_UNIT,
    P1,
    ORG,
  );
  await sql(
    `insert into public.stays
       (id, organization_id, property_id, accommodation_unit_id, user_id, stay_type, status, starts_on, ends_on)
     values ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'resident', 'in_house',
             app.property_today($3::uuid), null)`,
    RESIDENT_STAY,
    ORG,
    P1,
    RESIDENT_UNIT,
    RESIDENT,
  );
  const reported = await maintenance.report(OWNER, {
    propertyId: P1,
    unitId: UNIT_P1,
    title: "A photograph goes with this",
    priority: "urgent",
  });
  requestP1 = reported.requestId;
});

afterAll(async () => {
  await Promise.all([
    app.$disconnect(),
    worker.$disconnect(),
    owner.$disconnect(),
  ]);
});

describe("a photograph on a work order", () => {
  it("FL-S1-33: is stored, listed and read back byte for byte, and the read is logged", async () => {
    const before = store.keys().length;
    const { attachmentId } = await maintenance.attach(SCOPED, requestP1, {
      filename: "C:\\fakepath\\drain.jpg",
      contentType: "image/jpeg",
      body: jpegBytes,
      caption: "  The drain, before ",
    });
    expect(store.keys().length).toBe(before + 1);

    const listed = await maintenance.attachmentsOf(SCOPED, requestP1);
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({
      attachmentId,
      filename: "drain.jpg",
      contentType: "image/jpeg",
      sizeBytes: jpegBytes.byteLength,
      caption: "The drain, before",
    });

    const read = await maintenance.readAttachment(SCOPED, attachmentId);
    expect(read?.body).toEqual(jpegBytes);

    const logged = await row<{ uploads: string; downloads: string }>(
      `select count(*) filter (where action = 'upload') as uploads,
              count(*) filter (where action = 'download') as downloads
         from files.access_logs
        where object_id = (select file_object_id from public.maintenance_attachments where id = $1::uuid)`,
      attachmentId,
    );
    expect(Number(logged.uploads)).toBe(1);
    expect(Number(logged.downloads)).toBe(1);
  });

  it("FL-S1-33: the audit record names the action and holds none of the file", async () => {
    const found = await row<{ n: string; context: string }>(
      `select count(*) as n, max(context::text) as context from audit.records
        where organization_id = $1::uuid
          and action = 'maintenance_request.attachment_added'
          and subject_id = $2::uuid`,
      ORG,
      requestP1,
    );
    expect(Number(found.n)).toBeGreaterThanOrEqual(1);
    expect(found.context).not.toContain("drain");
  });

  it("FL-S1-38: a file is the type its bytes say, whatever the browser sent", async () => {
    const before = store.keys().length;
    await expect(
      maintenance.attach(SCOPED, requestP1, {
        filename: "manual.png",
        contentType: "image/png",
        body: pdfBytes,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
    await expect(
      maintenance.attach(SCOPED, requestP1, {
        filename: "page.html",
        contentType: "text/html",
        body: new TextEncoder().encode("<script>alert(1)</script>"),
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
    expect(store.keys().length).toBe(before);
  });

  it("FL-S1-39: ten megabytes and a byte is refused before the store is touched", async () => {
    const before = store.keys().length;
    const huge = new Uint8Array(10 * 1024 * 1024 + 1);
    huge.set([0xff, 0xd8, 0xff]);
    await expect(
      maintenance.attach(SCOPED, requestP1, {
        filename: "huge.jpg",
        contentType: "image/jpeg",
        body: huge,
      }),
    ).rejects.toBeInstanceOf(MaintenanceInputError);
    expect(store.keys().length).toBe(before);
  });

  it("FL-S1-42: somebody who may not attach is refused and nothing is left in the store", async () => {
    const before = store.keys().length;
    await expect(
      maintenance.attach(NO_PERMISSION, requestP1, {
        filename: "x.jpg",
        contentType: "image/jpeg",
        body: jpegBytes,
      }),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
    await expect(
      maintenance.attach(OTHER_OWNER, requestP1, {
        filename: "x.jpg",
        contentType: "image/jpeg",
        body: jpegBytes,
      }),
    ).rejects.toBeInstanceOf(MaintenanceRefusedError);
    expect(store.keys().length).toBe(before);
  });

  it("FL-S1-43: the attachment is invisible to another Organization and to a Staff Member with no permission", async () => {
    const [{ attachmentId }] = await maintenance
      .attachmentsOf(SCOPED, requestP1)
      .then((list) => list.map(({ attachmentId }) => ({ attachmentId })));
    expect(await maintenance.attachmentsOf(OTHER_OWNER, requestP1)).toEqual([]);
    expect(await maintenance.attachmentsOf(NO_PERMISSION, requestP1)).toEqual(
      [],
    );
    expect(
      await maintenance.readAttachment(OTHER_OWNER, attachmentId!),
    ).toBeNull();
    expect(
      await maintenance.readAttachment(NO_PERMISSION, attachmentId!),
    ).toBeNull();
  });

  it("FL-S1-33: a PDF is accepted, and a deployment with no store says so rather than failing", async () => {
    await expect(
      maintenance.attach(OWNER, requestP1, {
        filename: "manual.pdf",
        contentType: "application/pdf",
        body: pdfBytes,
      }),
    ).resolves.toHaveProperty("attachmentId");
    expect(maintenance.attachmentsAvailable()).toBe(true);
    expect(maintenanceWithoutStore.attachmentsAvailable()).toBe(false);
  });

  it("FL-S1-60: bytes tampered with in the store are refused on the way out", async () => {
    const { attachmentId } = await maintenance.attach(OWNER, requestP1, {
      filename: "tampered.jpg",
      contentType: "image/jpeg",
      body: jpegBytes,
    });
    const key = (
      await row<{ object_key: string }>(
        `select o.object_key from files.objects o
           join public.maintenance_attachments a on a.file_object_id = o.id
          where a.id = $1::uuid`,
        attachmentId,
      )
    ).object_key;
    store.tamper(key, new Uint8Array(jpegBytes.byteLength).fill(1));
    await expect(
      maintenance.readAttachment(OWNER, attachmentId),
    ).rejects.toThrow();
  });
});

describe("an export in the store", () => {
  it("FL-S1-55: is produced by the worker into the store, holds no bytes in its row, and is downloaded by its requester", async () => {
    const requested = await exportsModule.requestExport(OWNER, P1, {
      resourceTypes: ["rooms_beds"],
      format: "csv",
      requesterName: null,
    });
    await runner.processPendingExports();

    const stored = await row<{
      status: string;
      contentIsNull: boolean;
      file_object_id: string | null;
    }>(
      `select status, file_content is null as "contentIsNull", file_object_id
         from public.data_exports where id = $1::uuid`,
      requested.id,
    );
    expect(stored.status).toBe("ready");
    expect(stored.contentIsNull).toBe(true);
    expect(stored.file_object_id).not.toBeNull();

    const object = await row<{
      purpose: string;
      retention_until: Date | null;
      uploaded_by: string | null;
    }>(
      `select purpose, retention_until, uploaded_by from files.objects where id = $1::uuid`,
      stored.file_object_id,
    );
    expect(object.purpose).toBe("data_export");
    expect(object.uploaded_by).toBeNull();
    expect(object.retention_until!.getTime()).toBeGreaterThan(
      Date.now() + 6 * 86_400_000,
    );

    const file = await exportsModule.downloadExport(OWNER, requested.id);
    expect(file?.content).toContain("FIT-101");
    expect(
      await exportsModule.downloadExport(OTHER_OWNER, requested.id),
    ).toBeNull();
  });
});

describe("a logo in the store", () => {
  it("FL-S1-47: is saved to the store, read by the Resident's Stay, and replaced without leaving the old one behind", async () => {
    const first = png(300, 200);
    await branding.saveBrand(OWNER, {
      organizationId: ORG,
      primaryColor: "#0F5132",
      logo: first,
    });
    const firstRow = await row<{
      file_object_id: string;
      content: Buffer | null;
    }>(
      `select file_object_id, content from public.organization_brand_logos where organization_id = $1::uuid`,
      ORG,
    );
    expect(firstRow.file_object_id).not.toBeNull();
    expect(firstRow.content).toBeNull();

    const read = await branding.logoOfStay(RESIDENT, RESIDENT_STAY);
    expect(read?.contentType).toBe("image/png");
    expect(Buffer.from(read!.bytes).equals(first)).toBe(true);

    const second = png(320, 220);
    await branding.saveBrand(OWNER, { organizationId: ORG, logo: second });
    const secondRow = await row<{ file_object_id: string }>(
      `select file_object_id from public.organization_brand_logos where organization_id = $1::uuid`,
      ORG,
    );
    expect(secondRow.file_object_id).not.toBe(firstRow.file_object_id);
    const retired = await row<{ deleted_at: Date | null }>(
      `select deleted_at from files.objects where id = $1::uuid`,
      firstRow.file_object_id,
    );
    expect(retired.deleted_at).not.toBeNull();
    const again = await branding.logoOfStay(RESIDENT, RESIDENT_STAY);
    expect(Buffer.from(again!.bytes).equals(second)).toBe(true);
  });

  it("FL-S1-20: a Resident reads no file record but the logo's", async () => {
    const seen = await withOrganizationContext(
      app,
      { userId: RESIDENT },
      (tx) =>
        tx.$queryRawUnsafe<{ purpose: string }[]>(
          `select purpose from files.objects`,
        ),
    );
    expect(seen.length).toBeGreaterThan(0);
    expect(new Set(seen.map(({ purpose }) => purpose))).toEqual(
      new Set(["brand_logo"]),
    );
  });
});

describe("the retention sweep", () => {
  async function seedExpired(organizationId: string, past = true) {
    const body = new TextEncoder().encode(`expired ${randomUUID()}`);
    const id = randomUUID();
    const key = `${organizationId}/data_export/${id}`;
    await store.put({
      key,
      body,
      contentType: "text/csv",
      sha256: sha256Hex(body),
    });
    await sql(
      `insert into files.objects
         (id, organization_id, purpose, storage_driver, bucket, object_key,
          filename, content_type, size_bytes, sha256, retention_until)
       values ($1::uuid, $2::uuid, 'data_export', $3, $4, $5, 'old.csv', 'text/csv',
               $6::bigint, $7, now() ${past ? "- interval '1 day'" : "+ interval '30 days'"})`,
      id,
      organizationId,
      store.driver,
      store.bucket,
      key,
      body.byteLength,
      sha256Hex(body),
    );
    return { id, key };
  }

  it("FL-S1-30: removes the bytes of what is due, marks it, logs it, and leaves what is kept", async () => {
    const due = await seedExpired(ORG);
    const otherDue = await seedExpired(OTHER_ORG);
    const kept = await seedExpired(ORG, false);

    const report = await sweeper.sweep();
    expect(report.failures).toEqual([]);
    expect(report.deleted).toBeGreaterThanOrEqual(2);

    expect(store.keys()).not.toContain(due.key);
    expect(store.keys()).not.toContain(otherDue.key);
    expect(store.keys()).toContain(kept.key);

    const marked = await row<{ marked: boolean; logged: string }>(
      `select deleted_at is not null as marked,
              (select count(*) from files.access_logs where object_id = o.id and action = 'delete') as logged
         from files.objects o where id = $1::uuid`,
      due.id,
    );
    expect(marked.marked).toBe(true);
    expect(Number(marked.logged)).toBe(1);

    const second = await sweeper.sweep();
    expect(second.deleted).toBe(0);
  });

  it("FL-S1-59: a file in a store this process does not hold is left alone and counted, never marked", async () => {
    const stranger = randomUUID();
    await sql(
      `insert into files.objects
         (id, organization_id, purpose, storage_driver, bucket, object_key,
          filename, content_type, size_bytes, sha256, retention_until)
       values ($1::uuid, $2::uuid, 'data_export', 'memory', 'another-store', $3, 'old.csv',
               'text/csv', 5, $4, now() - interval '1 day')`,
      stranger,
      ORG,
      `${ORG}/data_export/${stranger}`,
      "a".repeat(64),
    );
    const report = await sweeper.sweep();
    expect(report.elsewhere).toBeGreaterThanOrEqual(1);
    const unchanged = await row<{ deleted_at: Date | null }>(
      `select deleted_at from files.objects where id = $1::uuid`,
      stranger,
    );
    expect(unchanged.deleted_at).toBeNull();
  });

  it("FL-S1-25: the sweeper's worker connection cannot read the table at all", async () => {
    await expect(
      worker.$queryRawUnsafe(`select count(*) from files.objects`),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("the service on its own", () => {
  it("FL-S1-61: refuses to read a file recorded for a different store", async () => {
    const other = createFileService({
      store: createMemoryObjectStore("elsewhere"),
    });
    const body = new TextEncoder().encode("a,b\n1,2\n");
    const stored = await withOrganizationContext(app, { userId: OWNER }, (tx) =>
      files.uploadWithin(tx, {
        organizationId: ORG,
        scopeId: null,
        purpose: "data_export",
        filename: "mismatch.csv",
        contentType: "text/csv",
        body,
        allowedContentTypes: ["text/csv"],
      }),
    );
    await expect(
      withOrganizationContext(app, { userId: OWNER }, (tx) =>
        other.downloadWithin(tx, stored.id),
      ),
    ).rejects.toBeInstanceOf(StoreMismatchError);
  });

  it("FL-S1-15: an upload is refused without a reach, and the bytes it stored are taken out again", async () => {
    const before = store.keys().length;
    await expect(
      withOrganizationContext(app, { userId: OTHER_OWNER }, (tx) =>
        files.uploadWithin(tx, {
          organizationId: ORG,
          scopeId: null,
          purpose: "data_export",
          filename: "nope.csv",
          contentType: "text/csv",
          body: new TextEncoder().encode("a"),
          allowedContentTypes: ["text/csv"],
        }),
      ),
    ).rejects.toThrow();
    expect(store.keys().length).toBe(before);
  });
});

import type { PrismaClient } from "@ranza/db";
import { StoreMismatchError, type ObjectStore } from "./contracts";

/**
 * The worker's half: removes the bytes of every file past its retention, and
 * says so in the record.
 *
 * It decides nothing about which files are due. The database does, in
 * `files.list_expired_objects()`, and each removal runs under the Organization
 * the file belongs to, so the worker can touch no file but the one it was told
 * about (ADR 0027). A file whose bytes live in a store this process is not
 * configured for is left alone and reported: removing it is another process's
 * job, and marking it deleted here would be a lie.
 */
export interface RetentionDeps {
  /** The worker's client, connected as `ranza_worker`. */
  db: PrismaClient;
  store: ObjectStore;
  /** Files looked at per pass. The database caps it at 200. */
  batchSize?: number;
}

export interface RetentionReport {
  examined: number;
  deleted: number;
  /** Due, but in a store this process does not hold. */
  elsewhere: number;
  failures: { objectId: string; error: unknown }[];
}

const JOB = "files.retention";
const TRANSACTION = { maxWait: 15_000, timeout: 60_000 };

interface Location {
  storage_driver: string;
  bucket: string;
  object_key: string;
}

export function createRetentionSweeper({
  db,
  store,
  batchSize,
}: RetentionDeps) {
  return {
    async sweep(): Promise<RetentionReport> {
      const due = await db.$queryRawUnsafe<
        { object_id: string; organization_id: string }[]
      >(
        "select object_id, organization_id from files.list_expired_objects($1::int)",
        batchSize ?? 50,
      );

      const report: RetentionReport = {
        examined: due.length,
        deleted: 0,
        elsewhere: 0,
        failures: [],
      };

      for (const {
        object_id: objectId,
        organization_id: organizationId,
      } of due) {
        try {
          const outcome = await db.$transaction(async (tx) => {
            await tx.$executeRawUnsafe(
              "select app.set_worker_context($1::uuid, $2)",
              organizationId,
              JOB,
            );
            const [location] = await tx.$queryRawUnsafe<Location[]>(
              "select * from files.expired_object_location($1::uuid)",
              objectId,
            );
            if (!location) return "gone" as const;
            if (
              location.storage_driver !== store.driver ||
              location.bucket !== store.bucket
            ) {
              throw new StoreMismatchError("another store holds this file");
            }
            await store.delete(location.object_key);
            const [marked] = await tx.$queryRawUnsafe<{ marked: boolean }[]>(
              "select files.mark_object_deleted($1::uuid) as marked",
              objectId,
            );
            return marked?.marked ? ("deleted" as const) : ("gone" as const);
          }, TRANSACTION);
          if (outcome === "deleted") report.deleted += 1;
        } catch (error) {
          if (error instanceof StoreMismatchError) report.elsewhere += 1;
          else report.failures.push({ objectId, error });
        }
      }
      return report;
    },
  };
}

export type RetentionSweeper = ReturnType<typeof createRetentionSweeper>;

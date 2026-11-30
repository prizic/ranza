import type { PrismaClient } from "@ranza/db";
import type { FileService } from "@ranza/platform-files";

export interface DataExportDeps {
  readonly db: PrismaClient;
  /**
   * Where a finished export's file is kept. Absent where the deployment has no
   * object store, and then an export is a row, as it always was (ADR 0074).
   * Exports already made stay readable either way: a row says which it is.
   */
  readonly files?: FileService;
}

/**
 * What a worker transaction uses: raw queries and the one statement that sets
 * its context. Narrower than the driver's client so a reader of this module can
 * see that it has no other way into the database.
 */
export interface ExportClient {
  $queryRaw<T>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>;
  $executeRaw(
    query: TemplateStringsArray,
    ...values: unknown[]
  ): Promise<number>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  $queryRawUnsafe<T>(query: string, ...values: unknown[]): Promise<T>;
}

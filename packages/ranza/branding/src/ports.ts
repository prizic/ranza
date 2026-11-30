import type { PrismaClient } from "@ranza/db";
import type { FileService } from "@ranza/platform-files";

/**
 * What the host must provide (ADR 0006).
 *
 * Nothing here is read from the environment, so this module cannot open its own
 * connection and therefore cannot choose its own database role.
 */
export interface BrandingDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: not an owner, no
   * BYPASSRLS. The policies are the whole of what bounds every command here,
   * and a privileged role is not subject to them.
   */
  readonly db: PrismaClient;
  /**
   * Where a logo is kept when the deployment has an object store. Absent, a logo
   * is bytes in the row, as it always was. A logo already stored in one place is
   * read from there whichever way this is set, except that a stored logo with no
   * store to read it from is no logo (ADR 0074).
   */
  readonly files?: FileService;
}

/** A transaction that already carries the acting user's request context. */
export type BrandingTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

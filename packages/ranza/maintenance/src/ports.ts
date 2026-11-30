import type { UnitWriteClient } from "@ranza/accommodation";
import type { PrismaClient } from "@ranza/db";
import type { AuditClient } from "@ranza/platform-audit";
import type { FileService } from "@ranza/platform-files";

/**
 * What the host must provide (ADR 0006).
 *
 * Nothing here is read from the environment, so this module cannot open its own
 * connection and therefore cannot choose its own database role. What a returned
 * room comes back as is not this module's to write: `apps/worker` applies it
 * through one function (ADR 0032), so the only client needed is the request one.
 */
export interface MaintenanceDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: not an owner, no
   * BYPASSRLS. The write policies are the whole of what bounds every command
   * here, and a privileged role is not subject to them.
   */
  db: PrismaClient;
  /**
   * Where photographs and PDFs are kept. Absent where the deployment has no
   * object store, and then a work order takes no attachment and says so,
   * rather than putting a photograph in a table (ADR 0074).
   */
  files?: FileService;
}

/** A transaction that writes a Unit and records what it did. */
export type WriteClient = UnitWriteClient & AuditClient;

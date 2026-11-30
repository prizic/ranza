import type { PrismaClient } from "@ranza/db";

/**
 * What the host must provide for this module to work.
 *
 * Nothing here is read from the environment (ADR 0006). The client MUST be
 * connected as `ranza_control_plane`: a role with no table grant that reaches
 * the database only through the `control_plane.*` functions. The host proves
 * that at start-up with `assertControlPlaneRoleSafety`, because a connection
 * URL cannot say it.
 */
export interface ControlPlaneDeps {
  db: PrismaClient;
}

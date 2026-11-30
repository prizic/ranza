import type { PrismaClient } from "@ranza/db";
import type { HttpTransport } from "./transport";

/**
 * What the host must provide (ADR 0006).
 *
 * Nothing here is read from the environment, so this module cannot open its own
 * connection, choose its own database role or find its own endpoint.
 */
export interface TurkeyPackDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: not an owner, no
   * BYPASSRLS. The policies and the functions are the whole of what bounds every
   * command here, and a privileged role is not subject to them.
   */
  readonly db: PrismaClient;
  /**
   * How a report or a document reaches the authority, for a Property whose
   * endpoint is not `xml_export`. Absent, nothing leaves: a file is exported and
   * a person records the outcome (ADR 0083).
   */
  readonly transport?: HttpTransport;
}

/** A transaction that already carries the acting user's request context. */
export type TurkeyPackTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

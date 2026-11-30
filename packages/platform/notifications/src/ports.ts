import type { PrismaClient } from "@ranza/db";
import type { EmailTransport, SmsTransport } from "./contracts";

/**
 * What the host must provide to send (ADR 0006).
 *
 * `db` is the worker's client, connected as `ranza_worker`: it holds no grant
 * on either table and reaches them only through three functions, so a client
 * connected as anything else will be refused rather than succeed with too much.
 * The module cannot check that, because it is handed a client and cannot know
 * what opened it; `apps/worker/src/composition.ts` does, at startup.
 *
 * The transports are the host's because a transport carries a credential, and a
 * module that read its own credential would be reading the environment. A
 * channel with no transport is not attempted: its messages stay queued, which
 * is what an unconfigured production worker wants — held, not lost, and not
 * marked sent.
 */
export interface DispatcherDeps {
  db: PrismaClient;
  emailTransport?: EmailTransport;
  smsTransport?: SmsTransport;
  /** Messages looked at per pass. Defaults to 20; the database caps it at 50. */
  batchSize?: number;
  /** Consecutive failures before a channel is left alone. Defaults to 5. */
  circuitFailureThreshold?: number;
  /** How long a channel is left alone, in milliseconds. Defaults to 60 000. */
  circuitCooldownMs?: number;
  /** For tests. */
  now?: () => number;
  /** For tests. Returns a number in [0, 1). */
  random?: () => number;
}

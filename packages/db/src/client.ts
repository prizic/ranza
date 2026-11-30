import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";

/**
 * How a client's connection pool behaves.
 *
 * Every value has a default, so a caller that passes nothing gets a bounded
 * pool rather than the driver's unbounded waits. A host that wants different
 * numbers states them; this package never reads them from the environment.
 */
export interface PoolOptions {
  /** The most connections this client holds open at once. */
  max?: number;
  /** How long an idle connection is kept before it is closed. */
  idleTimeoutMillis?: number;
  /** How long a caller waits for a connection before it is refused. */
  connectionTimeoutMillis?: number;
  /**
   * The longest any one statement may run, enforced by the server. A statement
   * over it is cancelled and raises, which a request can report; without it a
   * runaway query holds its connection until somebody notices.
   */
  statementTimeoutMillis?: number;
}

export const DEFAULT_POOL_OPTIONS = {
  max: 20,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  statementTimeoutMillis: 30_000,
} as const satisfies Required<PoolOptions>;

/**
 * Creates a database client for a given connection.
 *
 * This package deliberately reads no environment variables and holds no
 * singleton. The host composes its clients and passes them to modules, which is
 * what keeps a module portable: it cannot accidentally depend on one process's
 * configuration.
 *
 * Callers are responsible for pointing this at the right role. The runtime
 * connection must be RLS-subject — never a table owner or a BYPASSRLS role, or
 * every policy silently stops applying. Migrations use a separate direct
 * connection because a transaction-mode pooler cannot run DDL (ADR 0001).
 *
 * The statement timeout is sent as a connection parameter, which a
 * transaction-mode pooler may refuse; a host behind one passes
 * `statementTimeoutMillis: 0` and sets the limit on the role instead.
 */
export function createPrismaClient(
  connectionString: string,
  options: PoolOptions = {},
): PrismaClient {
  const pool = { ...DEFAULT_POOL_OPTIONS, ...options };
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString,
      max: pool.max,
      idleTimeoutMillis: pool.idleTimeoutMillis,
      connectionTimeoutMillis: pool.connectionTimeoutMillis,
      ...(pool.statementTimeoutMillis > 0
        ? { statement_timeout: pool.statementTimeoutMillis }
        : {}),
    }),
  });
}

export type { PrismaClient };

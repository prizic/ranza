import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import { generateApiKey, isApiKeyScope, type ApiKeyScope } from "./api-keys";

export type ApiKeyRefusal =
  "not_permitted" | "invalid" | "duplicate" | "too_many_keys";

const API_KEY_REFUSALS: readonly [sqlState: string, reason: ApiKeyRefusal][] = [
  ["42501", "not_permitted"],
  ["RZJ01", "invalid"],
  ["RZJ03", "duplicate"],
  ["RZJ04", "too_many_keys"],
];

export class ApiKeyRefusedError extends Error {
  readonly reason: ApiKeyRefusal;

  constructor(reason: ApiKeyRefusal, options?: { cause?: unknown }) {
    super(`the API key command was refused: ${reason}`, options);
    this.name = "ApiKeyRefusedError";
    this.reason = reason;
  }
}

/** What the caller supplied that cannot be used. Raised before any statement runs. */
export class ApiKeyInputError extends Error {
  readonly field: "name" | "scopes" | "expiresAt";

  constructor(field: "name" | "scopes" | "expiresAt") {
    super(`${field} cannot be used`);
    this.name = "ApiKeyInputError";
    this.field = field;
  }
}

export interface ApiKeyRecord {
  readonly id: string;
  readonly name: string;
  readonly keyPrefix: string;
  readonly scopes: readonly ApiKeyScope[];
  readonly status: "active" | "revoked";
  readonly expiresAt: Date | null;
  readonly lastUsedAt: Date | null;
  readonly createdAt: Date;
  readonly revokedAt: Date | null;
}

export interface CreateApiKeyInput {
  readonly organizationId: string;
  readonly name: string;
  readonly scopes: readonly string[];
  readonly expiresAt: Date | null;
}

export interface CreatedApiKey {
  readonly id: string;
  /** The only time the key exists in the clear. */
  readonly rawKey: string;
  readonly keyPrefix: string;
}

const NAME_MAX = 80;

function sqlStatesOf(error: unknown): readonly string[] {
  if (typeof error !== "object" || error === null) return [];
  const { code, meta } = error as {
    code?: unknown;
    meta?: {
      driverAdapterError?: {
        cause?: { code?: unknown; originalCode?: unknown };
      };
    };
  };
  const cause = meta?.driverAdapterError?.cause;
  return [code, cause?.code, cause?.originalCode].filter(
    (value): value is string => typeof value === "string",
  );
}

/**
 * Issuing, listing and revoking an Organization's API keys (ADR 0085). Every
 * command runs in the acting user's request context and is a function that asks
 * the gates itself; this module only makes the key, hashes it, and passes the
 * hash on, so the database never sees the raw key.
 */
export function createApiKeyCommands({ db }: { readonly db: PrismaClient }) {
  async function inContext<T>(
    userId: string,
    run: (client: PrismaClient) => Promise<T>,
  ): Promise<T> {
    try {
      return await withOrganizationContext(db, { userId }, (tx) =>
        run(tx as unknown as PrismaClient),
      );
    } catch (error) {
      const states = sqlStatesOf(error);
      const known = API_KEY_REFUSALS.find(([sqlState]) =>
        states.includes(sqlState),
      );
      if (known) throw new ApiKeyRefusedError(known[1], { cause: error });
      throw error;
    }
  }

  return {
    list: (userId: string, organizationId: string): Promise<ApiKeyRecord[]> =>
      inContext(userId, async (client) => {
        const rows = await client.$queryRaw<
          (Omit<ApiKeyRecord, "scopes" | "status"> & {
            scopes: string[];
            status: string;
          })[]
        >`
          select id, name, key_prefix as "keyPrefix", scopes, status,
                 expires_at as "expiresAt", last_used_at as "lastUsedAt",
                 created_at as "createdAt", revoked_at as "revokedAt"
            from public.public_api_keys
           where organization_id = ${organizationId}::uuid
           order by (status = 'active') desc, created_at desc`;
        return rows.map((row) => ({
          ...row,
          scopes: row.scopes.filter(isApiKeyScope),
          status: row.status === "revoked" ? "revoked" : "active",
        }));
      }),

    create: (
      userId: string,
      input: CreateApiKeyInput,
    ): Promise<CreatedApiKey> => {
      const name = input.name.trim();
      if (name === "" || name.length > NAME_MAX) {
        throw new ApiKeyInputError("name");
      }
      const scopes = [...new Set(input.scopes)];
      if (scopes.length === 0 || !scopes.every(isApiKeyScope)) {
        throw new ApiKeyInputError("scopes");
      }
      if (input.expiresAt !== null && input.expiresAt.getTime() <= Date.now()) {
        throw new ApiKeyInputError("expiresAt");
      }
      const key = generateApiKey();
      return inContext(userId, async (client) => {
        const [row] = await client.$queryRaw<{ id: string }[]>`
          select app.create_public_api_key(
                   ${input.organizationId}::uuid, ${name}, ${key.keyPrefix},
                   ${key.keyHash}, ${scopes}::text[], ${input.expiresAt}::timestamptz) as id`;
        if (row === undefined) throw new Error("the statement returned no row");
        return { id: row.id, rawKey: key.rawKey, keyPrefix: key.keyPrefix };
      });
    },

    revoke: (userId: string, keyId: string): Promise<void> =>
      inContext(userId, async (client) => {
        await client.$executeRaw`select app.revoke_public_api_key(${keyId}::uuid)`;
      }),
  };
}

export type ApiKeyCommands = ReturnType<typeof createApiKeyCommands>;

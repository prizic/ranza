import { z } from "zod";

const optionalNonEmptyString = z.string().trim().min(1).optional();
const optionalOrigin = z
  .url()
  .refine((value) => {
    const url = new URL(value);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.pathname === "/" &&
      (url.protocol === "https:" || (url.protocol === "http:" && loopback))
    );
  }, "Must be an HTTPS origin or an HTTP loopback origin")
  .optional();

/**
 * A 32-byte key as 64 hexadecimal characters, or as base64 or base64url. The
 * lengths are checked here without decoding, so this package needs nothing of
 * Node: 44 characters of base64 end in one `=`, and 43 of base64url end in none.
 */
const optionalEncryptionKey = z.preprocess(
  // A compose file passes an unset variable as "", which means "not configured".
  (value) =>
    typeof value === "string" && value.trim() === "" ? undefined : value,
  z
    .string()
    .trim()
    .regex(
      /^(?:[0-9a-fA-F]{64}|[A-Za-z0-9+/]{43}=|[A-Za-z0-9_-]{43})$/,
      "Must be 32 bytes, as 64 hexadecimal characters or as base64",
    )
    .optional(),
);

export const publicEnvironmentSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalNonEmptyString,
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
});

export const serverEnvironmentSchema = publicEnvironmentSchema.extend({
  ATTENDANCE_SCHEDULER_SECRET: optionalNonEmptyString,
  CONTROL_PLANE_DATABASE_URL: optionalNonEmptyString,
  CONTROL_PLANE_ORIGIN: optionalOrigin,
  CONTROL_PLANE_URL: optionalOrigin,
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  RANZA_SCHEDULER_SECRET: optionalNonEmptyString,
  RESEND_WEBHOOK_SECRET: optionalNonEmptyString,
  SENTRY_DSN: z.url().optional(),
  TRUSTED_PROXY_COUNT: optionalNonEmptyString,
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmptyString,
  WEBHOOK_ENCRYPTION_KEY_V1: optionalEncryptionKey,
  WIFI_ENCRYPTION_KEY_V1: optionalNonEmptyString,
  WORKSPACE_URL: optionalOrigin,
});

export function parsePublicEnvironment(input: unknown) {
  return publicEnvironmentSchema.parse(input);
}

export function parseServerEnvironment(input: unknown) {
  return serverEnvironmentSchema.parse(input);
}

/**
 * Where uploaded files live, as the storage module wants to be told
 * (`@ranza/platform-files`, ADR 0074). Declared here and not imported: this
 * package sits below every module and names none of them.
 */
export type FilesStorageConfiguration =
  | { driver: "none" }
  | { driver: "local"; directory: string }
  | {
      driver: "s3";
      endpoint: string;
      region: string;
      bucket: string;
      accessKeyId: string;
      secretAccessKey: string;
      forcePathStyle: boolean;
    };

const S3_VARIABLES = [
  "FILES_S3_ENDPOINT",
  "FILES_S3_REGION",
  "FILES_S3_BUCKET",
  "FILES_S3_ACCESS_KEY_ID",
  "FILES_S3_SECRET_ACCESS_KEY",
] as const;

function present(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

/**
 * Reads the storage settings from an environment and refuses the ones that
 * cannot work.
 *
 * Unset means files stay where they have always been, in the database: an
 * application must start before anybody has a bucket. A driver that IS chosen is
 * held to being complete in every environment, because a half-configured store
 * is never what an operator meant and the failure it would cause is at upload
 * time, in front of a user. The refusal names the variables that are missing and
 * never what they held.
 */
export function resolveFilesStorage(
  env: Readonly<Record<string, string | undefined>>,
): FilesStorageConfiguration {
  const driver = present(env.FILES_STORAGE_DRIVER)?.toLowerCase();

  if (driver === undefined) return { driver: "none" };

  if (driver === "local") {
    const directory = present(env.FILES_LOCAL_DIR);
    if (!directory) {
      throw new Error("FILES_STORAGE_DRIVER=local needs FILES_LOCAL_DIR");
    }
    return { driver: "local", directory };
  }

  if (driver === "s3") {
    const missing = S3_VARIABLES.filter((name) => !present(env[name]));
    if (missing.length > 0) {
      throw new Error(`FILES_STORAGE_DRIVER=s3 needs ${missing.join(", ")}`);
    }
    const endpoint = new URL(present(env.FILES_S3_ENDPOINT) as string);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(
      endpoint.hostname,
    );
    if (
      endpoint.protocol !== "https:" &&
      !(endpoint.protocol === "http:" && loopback)
    ) {
      throw new Error(
        "FILES_S3_ENDPOINT must be https, or http on this machine: credentials travel in every request",
      );
    }
    if (endpoint.username || endpoint.password) {
      throw new Error("FILES_S3_ENDPOINT must not carry credentials");
    }
    const style = present(env.FILES_S3_FORCE_PATH_STYLE)?.toLowerCase();
    if (style !== undefined && style !== "true" && style !== "false") {
      throw new Error("FILES_S3_FORCE_PATH_STYLE is true or false");
    }
    return {
      driver: "s3",
      endpoint: endpoint.origin + endpoint.pathname.replace(/\/$/, ""),
      region: present(env.FILES_S3_REGION) as string,
      bucket: present(env.FILES_S3_BUCKET) as string,
      accessKeyId: present(env.FILES_S3_ACCESS_KEY_ID) as string,
      secretAccessKey: present(env.FILES_S3_SECRET_ACCESS_KEY) as string,
      forcePathStyle: style === "true",
    };
  }

  throw new Error(`FILES_STORAGE_DRIVER is local or s3, not "${driver}"`);
}

/**
 * How online payments are configured for this process (ADR 0084).
 *
 * Optional on purpose: a host with no key still starts, serves everything
 * else, and says plainly on the gateway card that payments cannot be set up.
 * Declared here and not imported from the payments module, for the reason
 * `FilesStorageConfiguration` is: this package sits below every module.
 */
export interface PaymentsConfiguration {
  /** Hex of each 32-byte AES key, by version. Empty when none is set. */
  keys: Readonly<Record<number, string>>;
  /** The version new secrets are written under; null when there is no key. */
  currentVersion: number | null;
  /**
   * `live` talks to the providers' servers; `sandbox` answers in memory so a
   * sandbox gateway works with no keys and no network. Refused in production.
   */
  transport: "live" | "sandbox";
}

const PAYMENTS_KEY = /^PAYMENTS_ENCRYPTION_KEY_V(\d{1,4})$/;
const WEBHOOK_KEY = /^WEBHOOK_ENCRYPTION_KEY_V(\d{1,4})$/;
const WEBHOOK_KEY_SHAPE =
  /^(?:[0-9a-fA-F]{64}|[A-Za-z0-9+/]{43}=|[A-Za-z0-9_-]{43})$/;
const HEX_KEY = /^[0-9a-fA-F]{64}$/;

/**
 * The keys a webhook signing secret is encrypted under (ADR 0085, ADR 0086):
 * `WEBHOOK_ENCRYPTION_KEY_V<n>` for each version in use and
 * `WEBHOOK_ENCRYPTION_KEY_CURRENT` for the one new secrets are written under,
 * the way the payments keys are. With only `WEBHOOK_ENCRYPTION_KEY_V1` set the
 * current version is 1, which is how a deployment configured before rotation
 * existed keeps working unchanged.
 *
 * A key is returned as it was written (hex, base64 or base64url) because the
 * decoding is the integrations module's; this package sits below every module.
 */
export interface WebhookEncryptionConfiguration {
  /** Each configured key as written, by version. Empty when none is set. */
  keys: Readonly<Record<number, string>>;
  /** The version new secrets are written under; null when there is no key. */
  currentVersion: number | null;
}

export function resolveWebhookEncryptionConfiguration(
  env: Readonly<Record<string, string | undefined>>,
): WebhookEncryptionConfiguration {
  const keys: Record<number, string> = {};
  for (const [name, value] of Object.entries(env)) {
    const match = WEBHOOK_KEY.exec(name);
    const key = present(value);
    if (!match || key === undefined) continue;
    const version = Number(match[1]);
    if (version < 1) {
      throw new Error(`${name} names version 0: key versions start at 1`);
    }
    if (!WEBHOOK_KEY_SHAPE.test(key)) {
      throw new Error(
        `${name} must be 32 bytes, as 64 hexadecimal characters or as base64`,
      );
    }
    keys[version] = key;
  }
  const versions = Object.keys(keys).map(Number);
  const requested = present(env.WEBHOOK_ENCRYPTION_KEY_CURRENT);
  if (requested !== undefined && !/^\d{1,4}$/.test(requested)) {
    throw new Error(
      "WEBHOOK_ENCRYPTION_KEY_CURRENT must be a key version number",
    );
  }
  const current = requested === undefined ? undefined : Number(requested);
  if (current !== undefined && !(current in keys)) {
    throw new Error(
      "WEBHOOK_ENCRYPTION_KEY_CURRENT names a key version that is not set",
    );
  }
  return {
    keys,
    currentVersion:
      versions.length === 0 ? null : (current ?? Math.max(...versions)),
  };
}

export function resolvePaymentsConfiguration(
  env: Readonly<Record<string, string | undefined>>,
): PaymentsConfiguration {
  const keys: Record<number, string> = {};
  for (const [name, value] of Object.entries(env)) {
    const match = PAYMENTS_KEY.exec(name);
    const key = present(value);
    if (!match || key === undefined) continue;
    if (!HEX_KEY.test(key)) {
      throw new Error(`${name} must be 64 hexadecimal characters (32 bytes)`);
    }
    keys[Number(match[1])] = key;
  }
  const versions = Object.keys(keys).map(Number);
  const requested = present(env.PAYMENTS_ENCRYPTION_KEY_CURRENT);
  const current = requested === undefined ? undefined : Number(requested);
  if (current !== undefined && !(current in keys)) {
    throw new Error(
      "PAYMENTS_ENCRYPTION_KEY_CURRENT names a key version that is not set",
    );
  }

  const transport = present(env.PAYMENTS_TRANSPORT)?.toLowerCase() ?? "live";
  if (transport !== "live" && transport !== "sandbox") {
    throw new Error("PAYMENTS_TRANSPORT must be live or sandbox");
  }
  if (transport === "sandbox" && env.NODE_ENV === "production") {
    throw new Error("PAYMENTS_TRANSPORT=sandbox is refused in production");
  }

  return {
    keys,
    currentVersion:
      versions.length === 0 ? null : (current ?? Math.max(...versions)),
    transport,
  };
}

/**
 * How many reverse proxies stand between the internet and an application, which
 * is what decides how much of `X-Forwarded-For` can be believed (SF-DEF-06).
 *
 * Every proxy appends the address of whoever connected to it, so the entries a
 * client wrote itself are on the left and the ones the deployment's own proxies
 * wrote are on the right. Only the rightmost `count` are the deployment's; the
 * client's address is the one at that depth, and everything left of it is
 * whatever the caller claimed.
 *
 * One by default, which is how the storefront is deployed (Traefik in front).
 * Zero says there is no proxy, so the header is entirely the caller's and
 * nothing in it is believed. A deployment with a CDN in front of Traefik sets 2.
 * Anything that is not a whole number is refused rather than guessed at: a
 * count that is silently wrong either trusts a spoofed address or buckets every
 * caller together, and neither shows until somebody abuses the form.
 */
export const DEFAULT_TRUSTED_PROXY_COUNT = 1;
const MAX_TRUSTED_PROXY_COUNT = 10;

export function resolveTrustedProxyCount(
  env: Readonly<Record<string, string | undefined>>,
): number {
  const configured = present(env.TRUSTED_PROXY_COUNT);
  if (configured === undefined) return DEFAULT_TRUSTED_PROXY_COUNT;
  if (!/^\d{1,2}$/.test(configured)) {
    throw new Error(
      "TRUSTED_PROXY_COUNT is the number of reverse proxies in front of the application, a whole number from 0 to 10",
    );
  }
  const count = Number(configured);
  if (count > MAX_TRUSTED_PROXY_COUNT) {
    throw new Error(
      `TRUSTED_PROXY_COUNT is at most ${MAX_TRUSTED_PROXY_COUNT}: no deployment has more proxies than that, and a typo here would trust a header the caller wrote`,
    );
  }
  return count;
}

/**
 * The secret Resend signs its webhook deliveries with (NT-DEF-13). Optional: a
 * workspace without it still starts, and answers the provider with a refusal so
 * the delivery is retried once it is set, instead of accepting anything.
 * Refused when it is not shaped like one, and the refusal never says what it
 * held.
 */
export function resolveResendWebhookSecret(
  env: Readonly<Record<string, string | undefined>>,
): string | undefined {
  const configured = present(env.RESEND_WEBHOOK_SECRET);
  if (configured === undefined) return undefined;
  if (!/^(?:whsec_)?[A-Za-z0-9+/_=-]{16,200}$/.test(configured)) {
    throw new Error(
      "RESEND_WEBHOOK_SECRET is the signing secret Resend shows for the endpoint, which starts whsec_",
    );
  }
  return configured;
}

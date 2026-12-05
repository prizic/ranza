import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (relative: string) =>
  readFileSync(join(process.cwd(), relative), "utf8");

const COMPOSE = read("deploy/docker-compose.prod.yml");
const ENV_EXAMPLE = read("deploy/.env.prod.example");
const PGBOUNCER_INI = read("deploy/pgbouncer/pgbouncer.ini");
const USERLIST_EXAMPLE = read("deploy/pgbouncer/userlist.txt.example");
const DB_CLIENT = read("packages/db/src/client.ts");

function serviceBlock(name: string): string {
  const start = COMPOSE.indexOf(`\n  ${name}:\n`);
  if (start === -1) throw new Error(`service "${name}" not found in compose`);
  const rest = COMPOSE.slice(start + 1);
  const next = rest.slice(1).search(/\n(?:  [a-z0-9_-]+:|[a-z]+:)/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

function iniNumber(key: string): number {
  const match = new RegExp(`^${key}\\s*=\\s*(\\d+)`, "m").exec(PGBOUNCER_INI);
  if (!match) throw new Error(`${key} is not set in pgbouncer.ini`);
  return Number(match[1]);
}

const PUBLIC_APPS = ["workspace", "portal", "storefront"] as const;
const WEB_APPS = [...PUBLIC_APPS, "control-plane"] as const;

describe("production compose: replicas and zero-downtime shape", () => {
  it.each(WEB_APPS)(
    "%s has no container_name, so a replica can exist",
    (name) => {
      expect(serviceBlock(name)).not.toMatch(/^\s+container_name:/m);
    },
  );

  it.each(PUBLIC_APPS)("%s runs at least two replicas", (name) => {
    const replicas = /deploy:\s*\n\s+replicas:\s*(\d+)/.exec(
      serviceBlock(name),
    );
    expect(replicas, `${name} sets deploy.replicas`).not.toBeNull();
    expect(Number(replicas![1])).toBeGreaterThanOrEqual(2);
  });

  it.each(["worker", "control-plane"])(
    "%s runs exactly one replica",
    (name) => {
      const replicas = /deploy:\s*\n\s+replicas:\s*(\d+)/.exec(
        serviceBlock(name),
      );
      expect(Number(replicas?.[1])).toBe(1);
    },
  );

  it.each(WEB_APPS)("%s tells Traefik which network to use", (name) => {
    expect(serviceBlock(name)).toContain('"traefik.docker.network=web"');
  });

  it.each(WEB_APPS)("%s is healthy only when /api/ready answers", (name) => {
    const block = serviceBlock(name);
    expect(block).toContain("/api/ready");
    expect(block).toMatch(/healthcheck:/);
  });

  it.each([...WEB_APPS, "worker", "pgbouncer", "db"])(
    "%s has a stop_grace_period",
    (name) => {
      expect(serviceBlock(name)).toMatch(/stop_grace_period:\s*\d+s/);
    },
  );

  it.each([...WEB_APPS, "worker"])(
    "%s gives a request 30 seconds to finish",
    (name) => {
      const seconds = /stop_grace_period:\s*(\d+)s/.exec(serviceBlock(name));
      expect(Number(seconds![1])).toBeGreaterThanOrEqual(30);
    },
  );

  it.each([...WEB_APPS, "worker", "pgbouncer", "db"])(
    "%s cannot gain privileges",
    (name) => {
      // The block alone: the file header defines the anchor, so searching the
      // header too would pass for a service that never uses it.
      expect(serviceBlock(name)).toMatch(
        /<<: \*hardening|no-new-privileges:true/,
      );
    },
  );

  it("defines the hardening anchor with no-new-privileges", () => {
    expect(COMPOSE.slice(0, COMPOSE.indexOf("\nservices:"))).toContain(
      "no-new-privileges:true",
    );
  });

  it("never hands the worker a port or a route", () => {
    const worker = serviceBlock("worker");
    expect(worker).not.toContain("traefik.enable");
    expect(worker).not.toContain("- web");
  });
});

describe("production compose: every connection goes through PgBouncer", () => {
  it("pins PgBouncer by tag and digest", () => {
    expect(serviceBlock("pgbouncer")).toMatch(
      /image:\s*edoburu\/pgbouncer:v\d+\.\d+\.\d+-p\d+@sha256:[0-9a-f]{64}/,
    );
  });

  it("pools in transaction mode", () => {
    expect(PGBOUNCER_INI).toMatch(/^pool_mode\s*=\s*transaction\s*$/m);
    expect(PGBOUNCER_INI).toMatch(/^auth_type\s*=\s*scram-sha-256\s*$/m);
  });

  it("gives every runtime role the pooled address and nothing else", () => {
    const runtimeUrls = COMPOSE.match(
      /^\s+(?:DATABASE_URL|AUTH_DATABASE_URL|WORKER_DATABASE_URL|CONTROL_PLANE_DATABASE_URL):.*$/gm,
    );
    expect(runtimeUrls?.length).toBeGreaterThanOrEqual(7);
    for (const line of runtimeUrls ?? []) {
      expect(line).toContain("@pgbouncer:6432/ranza");
      expect(line).not.toContain("@db:5432");
    }
  });

  it("gives DIRECT_URL to migrate alone, straight to the database", () => {
    const direct = COMPOSE.match(/^\s+DIRECT_URL:.*$/gm);
    expect(direct).toHaveLength(1);
    expect(serviceBlock("migrate")).toContain("DIRECT_URL");
    expect(direct![0]).toContain("@db:5432/ranza");
    expect(direct![0]).not.toContain("pgbouncer");
  });

  it("gives the storefront the runtime role and no credential role", () => {
    const storefront = serviceBlock("storefront");
    expect(storefront).toContain("ranza_app");
    expect(storefront).not.toContain("AUTH_DATABASE_URL");
    expect(storefront).not.toContain("BETTER_AUTH_SECRET");
  });

  it("starts nothing before PgBouncer and the migration are ready", () => {
    for (const name of [...WEB_APPS, "worker"]) {
      const block = serviceBlock(name);
      expect(block).toMatch(/pgbouncer:\s*\n\s+condition: service_healthy/);
      expect(block).toMatch(
        /migrate:\s*\n\s+condition: service_completed_successfully/,
      );
    }
  });
});

describe("production compose: the connection budget adds up", () => {
  const maxConnections = Number(
    /max_connections=(\d+)/.exec(serviceBlock("db"))?.[1],
  );
  // What bypasses PgBouncer: migrate, backup.sh, restore drills,
  // post-deploy-verify.sh and a person with psql.
  const DIRECT_HEADROOM = 20;
  const ROLES_THROUGH_PGBOUNCER = 4;

  it("states PostgreSQL's limit instead of inheriting the image default", () => {
    expect(maxConnections).toBe(100);
  });

  it("caps what PgBouncer may open, leaving room for direct connections", () => {
    expect(iniNumber("max_db_connections")).toBeLessThanOrEqual(
      maxConnections - DIRECT_HEADROOM,
    );
  });

  it("sizes each role's pool so all four busy together stay under the cap", () => {
    expect(
      iniNumber("default_pool_size") * ROLES_THROUGH_PGBOUNCER,
    ).toBeLessThanOrEqual(iniNumber("max_db_connections"));
    expect(iniNumber("reserve_pool_size")).toBe(0);
  });

  it("lists exactly the roles that connect through it", () => {
    const listed = [...USERLIST_EXAMPLE.matchAll(/^"(ranza_[a-z_]+)"/gm)].map(
      (match) => match[1],
    );
    expect(listed.sort()).toEqual([
      "ranza_app",
      "ranza_auth",
      "ranza_control_plane",
      "ranza_worker",
    ]);
    expect(listed).toHaveLength(ROLES_THROUGH_PGBOUNCER);
  });

  it("does not let the owner role in through the pooler", () => {
    expect(USERLIST_EXAMPLE).not.toMatch(/^"ranza"\s/m);
  });

  it("ignores the statement_timeout parameter the database client sends", () => {
    expect(DB_CLIENT).toContain("statement_timeout");
    expect(PGBOUNCER_INI).toMatch(
      /^ignore_startup_parameters\s*=.*\bstatement_timeout\b/m,
    );
  });

  it("keeps a backstop for the timeout it ignored", () => {
    expect(iniNumber("query_timeout")).toBeGreaterThan(30);
  });

  it("has no admin console", () => {
    expect(PGBOUNCER_INI).toMatch(/^admin_users\s*=\s*$/m);
    expect(PGBOUNCER_INI).toMatch(/^stats_users\s*=\s*$/m);
  });
});

describe("production compose: every production variable is wired and documented", () => {
  const REQUIRED_IN_COMPOSE = [
    "DATABASE_URL",
    "AUTH_DATABASE_URL",
    "CONTROL_PLANE_DATABASE_URL",
    "WORKER_DATABASE_URL",
    "DIRECT_URL",
    "PAYMENTS_ENCRYPTION_KEY_V1",
    "PAYMENTS_ENCRYPTION_KEY_V2",
    "PAYMENTS_ENCRYPTION_KEY_CURRENT",
    "WEBHOOK_ENCRYPTION_KEY_V1",
    "WEBHOOK_ENCRYPTION_KEY_V2",
    "WEBHOOK_ENCRYPTION_KEY_CURRENT",
    "TRUSTED_PROXY_COUNT",
    "RESEND_API_KEY",
    "RESEND_WEBHOOK_SECRET",
    "EMAIL_FROM",
    "SMS_PROVIDER",
    "NETGSM_USERCODE",
    "NETGSM_PASSWORD",
    "NETGSM_MSGHEADER",
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_FROM",
    "FILES_STORAGE_DRIVER",
    "FILES_LOCAL_DIR",
    "FILES_S3_ENDPOINT",
    "FILES_S3_REGION",
    "FILES_S3_BUCKET",
    "FILES_S3_ACCESS_KEY_ID",
    "FILES_S3_SECRET_ACCESS_KEY",
    "FILES_S3_FORCE_PATH_STYLE",
    "BETTER_AUTH_SECRET",
    "TURNSTILE_SITE_KEY",
    "TURNSTILE_SECRET_KEY",
    "STOREFRONT_CALLER_SALT",
  ];

  it.each(REQUIRED_IN_COMPOSE)("%s is set in the compose file", (name) => {
    expect(COMPOSE).toMatch(new RegExp(`^\\s+${name}:`, "m"));
  });

  const COMPOSE_WITHOUT_COMMENTS = COMPOSE.split("\n")
    .filter((line) => !line.trimStart().startsWith("#"))
    .join("\n");

  const INTERPOLATED = [
    ...new Set(
      [...COMPOSE_WITHOUT_COMMENTS.matchAll(/\$\{([A-Z][A-Z0-9_]+)[:}-]/g)].map(
        (m) => m[1],
      ),
    ),
  ];

  it("reads some variables from the environment file", () => {
    expect(INTERPOLATED.length).toBeGreaterThan(20);
  });

  it.each(INTERPOLATED.filter((name) => name !== "RANZA_REVISION"))(
    "documents %s in .env.prod.example",
    (name) => {
      expect(ENV_EXAMPLE).toMatch(new RegExp(`^#?\\s*${name}=`, "m"));
    },
  );

  it.each([
    "POSTGRES_PASSWORD",
    "RANZA_APP_PASSWORD",
    "RANZA_AUTH_PASSWORD",
    "RANZA_WORKER_PASSWORD",
    "RANZA_CONTROL_PLANE_PASSWORD",
    "BETTER_AUTH_SECRET",
    "WORKSPACE_HOST",
    "PORTAL_HOST",
    "STOREFRONT_HOST",
    "CONTROL_PLANE_HOST",
  ])("refuses to start without %s", (name) => {
    expect(COMPOSE).toContain(`\${${name}:?}`);
  });

  it("hands the workspace and the worker the same webhook keyring", () => {
    for (const name of ["workspace", "worker"]) {
      expect(serviceBlock(name)).toContain("*webhook-keys");
    }
    expect(serviceBlock("portal")).not.toContain("*webhook-keys");
  });

  it("gives the Resend webhook secret to the workspace alone", () => {
    const holders = [...WEB_APPS, "worker"].filter((name) =>
      serviceBlock(name).includes("RESEND_WEBHOOK_SECRET"),
    );
    expect(holders).toEqual(["workspace"]);
  });

  it("gives the proxy count to every public application", () => {
    for (const name of WEB_APPS) {
      expect(serviceBlock(name)).toMatch(
        /<<:\s*\[\s*\*app-environment|TRUSTED_PROXY_COUNT/,
      );
    }
    expect(COMPOSE.slice(0, COMPOSE.indexOf("\nservices:"))).toContain(
      "TRUSTED_PROXY_COUNT",
    );
  });

  it("leaves a placeholder value for no secret in the example", () => {
    const secrets = ENV_EXAMPLE.match(
      /^[A-Z0-9_]*(?:PASSWORD|SECRET|KEY|TOKEN)[A-Z0-9_]*=.+$/gm,
    );
    expect(secrets ?? []).toEqual([]);
  });
});

describe("production scripts", () => {
  it.each([
    "deploy/backup-offhost.sh",
    "deploy/restore-verify-cron.sh",
    "deploy/post-deploy-verify.sh",
    "deploy/rollout.sh",
    "deploy/pgbouncer/render-userlist.sh",
  ])("%s is executable and says set -euo pipefail", (file) => {
    expect(statSync(join(process.cwd(), file)).mode & 0o111).not.toBe(0);
    expect(read(file)).toMatch(/^set -euo pipefail$/m);
  });
});

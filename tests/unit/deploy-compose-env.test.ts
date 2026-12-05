import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  resolveFilesStorage,
  resolvePaymentsConfiguration,
  resolveWebhookEncryptionConfiguration,
} from "../../packages/config/src";
import {
  resolveEmailTransport,
  resolveSmsTransport,
} from "../../packages/platform/notifications/src";

const COMPOSE = readFileSync(
  join(process.cwd(), "deploy/docker-compose.yml"),
  "utf8",
);
const ENV_EXAMPLE = readFileSync(
  join(process.cwd(), "deploy/.env.example"),
  "utf8",
);

function serviceBlock(name: string): string {
  const start = COMPOSE.indexOf(`\n  ${name}:\n`);
  if (start === -1) throw new Error(`service "${name}" not found in compose`);
  const rest = COMPOSE.slice(start + 1);
  const next = rest.slice(1).search(/\n(?:  [a-z0-9_-]+:|[a-z]+:)/);
  return next === -1 ? rest : rest.slice(0, next + 1);
}

describe("deploy compose environment wiring", () => {
  it("documents every optional production integration variable in .env.example", () => {
    const requiredVars = [
      "RESEND_API_KEY",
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
      "PAYMENTS_ENCRYPTION_KEY_V1",
      "PAYMENTS_ENCRYPTION_KEY_V2",
      "PAYMENTS_ENCRYPTION_KEY_CURRENT",
      "WEBHOOK_ENCRYPTION_KEY_V1",
      "WEBHOOK_ENCRYPTION_KEY_V2",
      "WEBHOOK_ENCRYPTION_KEY_CURRENT",
      "TURNSTILE_SITE_KEY",
      "TURNSTILE_SECRET_KEY",
      "STOREFRONT_CALLER_SALT",
      "CONTROL_PLANE_HOST",
      "RANZA_CONTROL_PLANE_PASSWORD",
    ];

    for (const name of requiredVars) {
      expect(ENV_EXAMPLE, `deploy/.env.example missing ${name}`).toContain(
        name,
      );
    }
  });

  it("wires each service with the integration variables its runtime reads", () => {
    const workspace = serviceBlock("workspace");
    expect(workspace).toContain("*email-environment");
    expect(workspace).toContain("*files-environment");
    expect(workspace).toContain("WORKER_DATABASE_URL:");
    expect(workspace).toContain("PAYMENTS_ENCRYPTION_KEY_V1:");
    expect(workspace).toContain("PAYMENTS_ENCRYPTION_KEY_V2:");
    expect(workspace).toContain("PAYMENTS_ENCRYPTION_KEY_CURRENT:");
    expect(workspace).toContain("WEBHOOK_ENCRYPTION_KEY_V1:");
    expect(workspace).toContain("WEBHOOK_ENCRYPTION_KEY_V2:");
    expect(workspace).toContain("WEBHOOK_ENCRYPTION_KEY_CURRENT:");

    const portal = serviceBlock("portal");
    expect(portal).toContain("*email-environment");
    expect(portal).toContain("*files-environment");

    const worker = serviceBlock("worker");
    expect(worker).toContain("*email-environment");
    expect(worker).toContain("*files-environment");
    expect(worker).toContain("SMS_PROVIDER:");
    expect(worker).toContain("NETGSM_USERCODE:");
    expect(worker).toContain("TWILIO_ACCOUNT_SID:");
    expect(worker).toContain("WEBHOOK_ENCRYPTION_KEY_V1:");
    expect(worker).toContain("WEBHOOK_ENCRYPTION_KEY_V2:");
    expect(worker).toContain("WEBHOOK_ENCRYPTION_KEY_CURRENT:");

    const storefront = serviceBlock("storefront");
    expect(storefront).toContain("TURNSTILE_SECRET_KEY:");
    expect(storefront).toContain("STOREFRONT_CALLER_SALT:");

    const controlPlane = serviceBlock("control-plane");
    expect(controlPlane).toContain("CONTROL_PLANE_DATABASE_URL:");
    expect(controlPlane).toContain("AUTH_DATABASE_URL:");
  });

  it("treats empty strings from Docker Compose ${VAR:-} as unset cleanly", () => {
    const emptyComposeEnv: Record<string, string> = {
      NODE_ENV: "production",
      FILES_STORAGE_DRIVER: "",
      FILES_LOCAL_DIR: "",
      FILES_S3_ENDPOINT: "",
      FILES_S3_REGION: "",
      FILES_S3_BUCKET: "",
      FILES_S3_ACCESS_KEY_ID: "",
      FILES_S3_SECRET_ACCESS_KEY: "",
      FILES_S3_FORCE_PATH_STYLE: "",
      PAYMENTS_ENCRYPTION_KEY_V1: "",
      PAYMENTS_ENCRYPTION_KEY_V2: "",
      PAYMENTS_ENCRYPTION_KEY_CURRENT: "",
      WEBHOOK_ENCRYPTION_KEY_V1: "",
      WEBHOOK_ENCRYPTION_KEY_V2: "",
      WEBHOOK_ENCRYPTION_KEY_CURRENT: "",
      RESEND_API_KEY: "",
      EMAIL_FROM: "",
      SMS_PROVIDER: "",
      NETGSM_USERCODE: "",
      NETGSM_PASSWORD: "",
      NETGSM_MSGHEADER: "",
      TWILIO_ACCOUNT_SID: "",
      TWILIO_AUTH_TOKEN: "",
      TWILIO_FROM: "",
    };

    expect(resolveFilesStorage(emptyComposeEnv)).toEqual({ driver: "none" });
    expect(resolvePaymentsConfiguration(emptyComposeEnv)).toEqual({
      keys: {},
      currentVersion: null,
      transport: "live",
    });

    expect(resolveWebhookEncryptionConfiguration(emptyComposeEnv)).toEqual({
      keys: {},
      currentVersion: null,
    });

    const email = resolveEmailTransport({
      production: true,
      log: () => {},
      apiKey: emptyComposeEnv.RESEND_API_KEY,
      fromAddress: emptyComposeEnv.EMAIL_FROM,
    });
    expect(email.mode).toBe("disabled");
    expect(email.transport).toBeUndefined();

    const sms = resolveSmsTransport({
      production: true,
      log: () => {},
      provider: emptyComposeEnv.SMS_PROVIDER,
      netgsm: {
        usercode: emptyComposeEnv.NETGSM_USERCODE,
        password: emptyComposeEnv.NETGSM_PASSWORD,
        msgheader: emptyComposeEnv.NETGSM_MSGHEADER,
      },
      twilio: {
        accountSid: emptyComposeEnv.TWILIO_ACCOUNT_SID,
        authToken: emptyComposeEnv.TWILIO_AUTH_TOKEN,
        from: emptyComposeEnv.TWILIO_FROM,
      },
    });
    expect(sms.mode).toBe("disabled");
    expect(sms.transport).toBeUndefined();
  });
});

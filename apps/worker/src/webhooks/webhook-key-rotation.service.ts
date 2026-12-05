import { Inject, Injectable } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { WebhookKeyRotation } from "@ranza/integrations";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { WEBHOOK_KEY_ROTATION } from "./tokens";

/**
 * Rewrites webhook signing secrets that are stored under an older encryption
 * key, or in the clear, under the current one (ADR 0086, LY-DEF-05).
 *
 * Like the delivery service this decides *when* and nothing else: which rows
 * are stale, and whether a rewrite still applies, are the database's, reached
 * through `@ranza/integrations`. A pass with nothing to do is one cheap query,
 * so it runs every few minutes on every replica; a rewrite is a compare and
 * swap, so two replicas cannot undo each other.
 *
 * A pass that rewrote or could not rewrite anything is logged with counts and
 * nothing else: never a secret, a key or a ciphertext. A secret that cannot be
 * opened is an error line, because rotating a key away from a secret that still
 * needs it is exactly what an operator must hear about before they retire it.
 */
@Injectable()
export class WebhookKeyRotationService {
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(WEBHOOK_KEY_ROTATION)
    private readonly rotation: WebhookKeyRotation | null,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("webhooks.reencrypt", 5 * 60_000)
  async tick(): Promise<void> {
    // No key is configured: nothing is encrypted, so nothing is stale.
    if (this.rotation === null || this.pass) return;
    const rotation = this.rotation;
    this.pass = this.run(rotation).finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(rotation: WebhookKeyRotation): Promise<void> {
    await observePass(this.telemetry, "webhooks.reencrypt", async (log) => {
      const report = await rotation.reencryptStaleSecrets();
      if (report.organizations === 0) return;
      const meta = {
        organizations: report.organizations,
        rewritten: report.rewritten,
        dropped: report.dropped,
        raced: report.raced,
        unreadable: report.unreadable,
      };
      this.telemetry.metrics.incCounter(
        "worker.webhook_secrets_rewritten",
        {},
        report.rewritten,
      );
      if (report.unreadable > 0) {
        log.error("webhook.secrets_unreadable", { meta });
      } else {
        log.info("webhook.secrets_reencrypted", { meta });
      }
    });
  }
}

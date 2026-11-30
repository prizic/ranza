import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { WebhookDelivery } from "@ranza/integrations";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { WEBHOOK_DELIVERY } from "./tokens";

/**
 * Sends the webhook deliveries that are due (ADR 0045).
 *
 * Like the outbox dispatcher and the export runner, this class decides *when*
 * and nothing else. Which deliveries are due, the secret each is signed with,
 * the schedule of retries and what an outcome does to the failure an operator
 * sees are the database's, reached through `@ranza/integrations`. Every replica
 * runs this interval; the lease on each delivery is what makes that safe.
 *
 * Every delivery that reached a final state is logged with its ids and its
 * code: a webhook that is delivered, or that has stopped being retried, is a
 * transition somebody may need to find in this log, and the row holds no more
 * of it than a code and a status. No URL, header, secret or body is written
 * here; the only exceptions that reach it are the database's.
 */
@Injectable()
export class WebhookDeliveryService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(WEBHOOK_DELIVERY) private readonly delivery: WebhookDelivery,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("webhooks.deliver", 3_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    // The pass could not even ask what is due — the database is unreachable, or
    // a grant has gone. `observePass` logs it rather than throwing: a rejection
    // in a scheduled callback takes the process down.
    await observePass(this.telemetry, "webhooks.deliver", async (log) => {
      const report = await this.delivery.processDueDeliveries();
      for (const outcome of report.outcomes) {
        const meta = {
          deliveryId: outcome.deliveryId,
          eventType: outcome.eventType,
          attempt: outcome.attempt,
          failure: outcome.failure ?? null,
          statusCode: outcome.statusCode,
        };
        this.telemetry.metrics.incCounter("worker.webhooks", {
          outcome: outcome.status ?? "discarded",
        });
        if (outcome.status === null) {
          log.warn("webhook.attempt_discarded", {
            meta: { deliveryId: outcome.deliveryId },
          });
        } else if (outcome.status === "retrying") {
          log.warn("webhook.attempt_failed", { meta });
        } else if (outcome.status === "failed") {
          log.error("webhook.delivery_failed", { meta });
        } else {
          log.info("webhook.delivered", { meta });
        }
      }
      for (const lost of report.unrecorded) {
        // Will be leased again and sent with the same Idempotency-Key.
        log.error("webhook.outcome_unrecorded", {
          meta: { deliveryId: lost.deliveryId },
          error: lost.error,
        });
      }
    });
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}

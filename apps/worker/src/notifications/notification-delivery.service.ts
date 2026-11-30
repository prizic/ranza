import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
} from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { NotificationDispatcher } from "@ranza/platform-notifications";
import { NOTIFICATION_DISPATCHER } from "./tokens";

/**
 * Sends the messages that are due (ADR 0069).
 *
 * Like the outbox dispatcher and the webhook runner, this class decides *when*
 * and nothing else. Which messages are due, the lease, the backoff, the circuit
 * that leaves a failing provider alone and what an outcome does to the message
 * are in `@ranza/platform-notifications` and the database. Every replica runs
 * this interval; the lease on each message is what makes that safe.
 *
 * Every message that reached a state somebody may need to find is logged with
 * its ids and its code: sent, scheduled to retry, or given up on. No recipient,
 * subject, body or link is written here, because a log is read by more people
 * than a mailbox and a body can carry a credential.
 */
@Injectable()
export class NotificationDeliveryService implements OnApplicationShutdown {
  private readonly logger = new Logger(NotificationDeliveryService.name);
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(NOTIFICATION_DISPATCHER)
    private readonly dispatcher: NotificationDispatcher,
  ) {}

  @Interval("notifications.deliver", 3_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    try {
      const report = await this.dispatcher.dispatch();
      for (const outcome of report.outcomes) {
        const subject = `message ${outcome.messageId} (${outcome.templateKey}, ${outcome.channel}) attempt ${outcome.attempt}`;
        if (outcome.status === "sent") {
          this.logger.log(`notification.sent: ${subject}`);
        } else if (outcome.status === "failed") {
          this.logger.warn(
            `notification.attempt_failed: ${subject} as ${outcome.providerStatus}, will retry`,
          );
        } else {
          this.logger.error(
            `notification.dead_lettered: ${subject} stopped as ${outcome.providerStatus}`,
          );
        }
      }
      for (const channel of report.pausedChannels) {
        this.logger.warn(
          `notification.channel_paused: ${channel} is not being attempted while its provider recovers`,
        );
      }
      for (const lost of report.unrecorded) {
        this.logger.error(
          `notification.outcome_unrecorded: message ${lost.messageId} will be leased again and sent with the same idempotency key: ${describe(lost.error)}`,
        );
      }
    } catch (error) {
      // The pass could not even ask what is due: the database is unreachable or
      // a grant has gone. Logged rather than thrown, because a rejection in a
      // scheduled callback takes the process down.
      this.logger.error(`notification.pass_failed: ${describe(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

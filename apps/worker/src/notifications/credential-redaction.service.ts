import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { CredentialRedactor } from "@ranza/platform-notifications";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { TELEMETRY } from "../tokens";
import { CREDENTIAL_REDACTOR } from "./tokens";

/**
 * Blanks the bodies of invitations and resets once their links have lapsed
 * (NT-DEF-13).
 *
 * This class decides *when* and nothing else. Which bodies, how old and what is
 * kept are the database's (`notifications.redact_expired_credentials()`), and
 * the sweep is idempotent, so every replica running this interval is safe. Hourly:
 * the cutoff is thirty days, so being an hour late changes nothing and a pass
 * with nothing to blank is one query.
 */
@Injectable()
export class CredentialRedactionService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(CREDENTIAL_REDACTOR) private readonly redactor: CredentialRedactor,
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  @Interval("notifications.redact_credentials", 3_600_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    await observePass(
      this.telemetry,
      "notifications.redact_credentials",
      async (log) => {
        const blanked = await this.redactor.redactExpired();
        this.telemetry.metrics.incCounter(
          "worker.notifications.bodies_redacted",
          {},
          blanked,
        );
        if (blanked > 0) {
          log.info("notifications.credentials_redacted", {
            meta: { blanked },
          });
        }
      },
    );
  }

  /** Stop starting passes, and let the current one finish. */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}

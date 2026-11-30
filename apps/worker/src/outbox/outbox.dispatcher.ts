import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import { Interval } from "@nestjs/schedule";
import type { OutboxDispatcher } from "@ranza/platform-outbox";
import { TELEMETRY } from "../tokens";
import { observePass, type WorkerTelemetry } from "../telemetry";
import { OUTBOX_DISPATCHER, SUBSCRIPTIONS } from "./tokens";
import type { OutboxSubscription } from "@ranza/platform-outbox";

/**
 * The only thing this class does is decide *when*.
 *
 * Claiming, the lease, idempotency and the retry schedule all live in
 * `@ranza/platform-outbox`, and that split is the rule rather than a preference:
 * a Nest provider wraps something the composition root already built, and holds
 * no logic of its own (ADR 0016). If this file ever contains a query, the
 * boundary has been crossed.
 */
@Injectable()
export class OutboxDispatcherService implements OnApplicationShutdown {
  private stopping = false;
  private pass: Promise<void> | null = null;

  constructor(
    @Inject(OUTBOX_DISPATCHER) private readonly outbox: OutboxDispatcher,
    @Inject(SUBSCRIPTIONS)
    private readonly subscriptions: readonly OutboxSubscription[],
    @Inject(TELEMETRY) private readonly telemetry: WorkerTelemetry,
  ) {}

  /**
   * Overlap is prevented by `pass`, not by the interval being longer than the
   * work. Two passes in one process would claim the same rows — `for update
   * skip locked` protects one worker from another, and nothing protects a
   * process from itself.
   */
  @Interval("outbox.dispatch", 2_000)
  async tick(): Promise<void> {
    if (this.stopping || this.pass) return;
    this.pass = this.run().finally(() => {
      this.pass = null;
    });
    await this.pass;
  }

  private async run(): Promise<void> {
    // A pass that could not even claim — the database is unreachable, or a
    // grant has gone — is logged and counted by `observePass` and not thrown.
    await observePass(this.telemetry, "outbox.dispatch", async (log) => {
      const report = await this.outbox.dispatch(this.subscriptions);
      const { metrics } = this.telemetry;
      for (const result of ["published", "failed", "dead"] as const) {
        metrics.incCounter("worker.outbox.events", { result }, report[result]);
      }
      if (report.claimed > 0)
        log.info("outbox.dispatched", { meta: { ...report } });
      if (report.dead > 0) {
        // An event nobody will retry again. Loud, because nothing else will
        // ever mention it: a dead letter is not deleted, and is also not read
        // by anything that would notice.
        log.error("outbox.events_dead", { meta: { dead: report.dead } });
      }
    });
  }

  /**
   * Stop claiming, and finish what is claimed.
   *
   * Exiting mid-pass would not lose an event — the lease expires and another
   * worker takes it — but it would leave one waiting two minutes for no reason,
   * on every deploy.
   */
  async onApplicationShutdown(): Promise<void> {
    this.stopping = true;
    await this.pass;
  }
}

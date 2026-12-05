import type { PrismaClient } from "@ranza/db";
import {
  enqueueWorkerMessageWithin,
  LOCALES,
  type NotificationChannel,
  type NotificationLocale,
} from "@ranza/platform-notifications";
import { renderMessage } from "./render";

/**
 * Telling a Resident their own instalment is overdue, from the worker
 * (NT-DEF-02).
 *
 * The guardian's alert already existed; the Resident's own did not, so the
 * person who owed the money was the last to hear of it. Which instalment is due
 * to be said, and to whom, is the database's answer
 * (`app.resident_overdue_alerts_pending()`), what is said is `render.ts`, and the
 * same instalment is never queued twice because the queue's idempotency key says
 * so: `overdue_instalment:<instalment>:<channel>`, once, however many passes.
 * That is deliberately not per day. The guardian is written to once; so is the
 * Resident, and a reminder every morning is a decision for a later change.
 *
 * Nothing here is logged with a name, an address or a number.
 */

export const RESIDENT_OVERDUE_ALERTS_JOB = "resident-overdue-alerts";

const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

type Channel = Extract<NotificationChannel, "email" | "sms">;

export interface ResidentOverdueAlertsDeps {
  /** `ranza_worker`: the worker's own role (ADR 0018), and nothing else. */
  db: PrismaClient;
}

export interface ResidentOverdueAlertFailure {
  organizationId: string;
  /** `read` when what was due could not be asked for at all. */
  kind: "read" | "instalment";
  error: unknown;
}

export interface ResidentOverdueAlertReport {
  organizations: number;
  queued: number;
  alreadyQueued: number;
  failures: ResidentOverdueAlertFailure[];
}

interface Pending {
  subjectId: string;
  organizationId: string;
  organizationName: string;
  locale: string;
  residentName: string;
  residentEmail: string | null;
  residentPhone: string | null;
  amountMinor: string;
  currency: string;
  dueOn: string;
}

function localeOf(value: string): NotificationLocale {
  return (LOCALES as readonly string[]).includes(value)
    ? (value as NotificationLocale)
    : "tr";
}

export function createResidentOverdueAlerts(deps: ResidentOverdueAlertsDeps) {
  async function organizationsDue(): Promise<string[]> {
    const rows = await deps.db.$queryRaw<{ organizationId: string }[]>`
      select organization_id as "organizationId"
        from app.organizations_with_resident_overdue_alerts_due()
    `;
    return rows.map((row) => row.organizationId);
  }

  async function pendingFor(organizationId: string): Promise<Pending[]> {
    return deps.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        organizationId,
        RESIDENT_OVERDUE_ALERTS_JOB,
      );
      return tx.$queryRaw<Pending[]>`
        select subject_id         as "subjectId",
               organization_id    as "organizationId",
               organization_name  as "organizationName",
               locale,
               resident_name      as "residentName",
               resident_email     as "residentEmail",
               resident_phone     as "residentPhone",
               amount_minor::text as "amountMinor",
               currency,
               due_on::text       as "dueOn"
          from app.resident_overdue_alerts_pending()
      `;
    }, TRANSACTION);
  }

  /**
   * One instalment is one transaction: both of a Resident's channels are queued
   * or neither is, so a failure on the second cannot leave an instalment spoken
   * for by email while the sms is lost.
   */
  async function queueOne(
    item: Pending,
  ): Promise<{ queued: number; alreadyQueued: number }> {
    const channels: [Channel, string][] = [];
    if (item.residentEmail) channels.push(["email", item.residentEmail]);
    if (item.residentPhone) channels.push(["sms", item.residentPhone]);
    const locale = localeOf(item.locale);

    return deps.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        item.organizationId,
        RESIDENT_OVERDUE_ALERTS_JOB,
      );
      let queued = 0;
      let alreadyQueued = 0;
      for (const [channel, address] of channels) {
        const rendered = renderMessage(
          "overdue_instalment_alert",
          locale,
          {
            audience: "resident",
            recipientName: item.residentName,
            residentName: item.residentName,
            organizationName: item.organizationName,
            amountMinor: Number(item.amountMinor),
            currency: item.currency,
            dueDate: item.dueOn,
          },
          channel,
        );
        const outcome = await enqueueWorkerMessageWithin(tx, {
          organizationId: item.organizationId,
          channel,
          recipient: address,
          locale,
          templateKey: "overdue_instalment_alert",
          subject: rendered.subject,
          bodyText: rendered.bodyText,
          bodyHtml: rendered.bodyHtml,
          idempotencyKey: `overdue_instalment:${item.subjectId}:${channel}`,
        });
        if (outcome.enqueued) queued += 1;
        else alreadyQueued += 1;
      }
      return { queued, alreadyQueued };
    }, TRANSACTION);
  }

  async function queueDueAlerts(): Promise<ResidentOverdueAlertReport> {
    const organizations = await organizationsDue();
    const report: ResidentOverdueAlertReport = {
      organizations: organizations.length,
      queued: 0,
      alreadyQueued: 0,
      failures: [],
    };
    for (const organizationId of organizations) {
      let items: Pending[];
      try {
        items = await pendingFor(organizationId);
      } catch (error) {
        report.failures.push({ organizationId, kind: "read", error });
        continue;
      }
      for (const item of items) {
        try {
          const outcome = await queueOne(item);
          report.queued += outcome.queued;
          report.alreadyQueued += outcome.alreadyQueued;
        } catch (error) {
          report.failures.push({ organizationId, kind: "instalment", error });
        }
      }
    }
    return report;
  }

  return { queueDueAlerts };
}

export type ResidentOverdueAlerts = ReturnType<
  typeof createResidentOverdueAlerts
>;

import type { PrismaClient } from "@ranza/db";
import {
  enqueueWorkerMessageWithin,
  LOCALES,
  type NotificationChannel,
  type NotificationLocale,
} from "@ranza/platform-notifications";
import { renderMessage, type TemplateKey } from "./render";

/**
 * Telling a Resident's guardian (veli), from the worker (RANZ-112).
 *
 * Three things a guardian is written to about: an instalment that has fallen
 * overdue, a leave request that was decided, and a night the Resident was not in
 * and had no leave for. Which of them is due is the database's answer
 * (`app.guardian_alerts_pending()`, one definition shared with the tests); what
 * is said is `render.ts`; and the same cause is never queued twice because the
 * queue's idempotency key says so, not because this pass remembers.
 *
 * Nothing here is logged with a name, an address or a number. A failure names
 * the Organization, the kind and the error; the message that failed is found
 * through the queue, which keeps its own record.
 */

export const GUARDIAN_ALERTS_JOB = "guardian-alerts";

const TRANSACTION = { maxWait: 15_000, timeout: 30_000 };

export interface GuardianAlertsDeps {
  /** `ranza_worker`: the worker's own role (ADR 0018), and nothing else. */
  db: PrismaClient;
}

export type GuardianAlertKind =
  "instalment_overdue" | "leave_decided" | "absence";

export interface GuardianAlertFailure {
  organizationId: string;
  /** `read` when what was due could not be asked for at all. */
  kind: GuardianAlertKind | "read";
  error: unknown;
}

export interface GuardianAlertReport {
  /** Organizations with somebody to write to this pass. */
  organizations: number;
  /** Messages newly queued, one per guardian and channel. */
  queued: number;
  /** Messages that were already queued by an earlier pass. */
  alreadyQueued: number;
  failures: GuardianAlertFailure[];
}

interface Pending {
  kind: GuardianAlertKind;
  subjectId: string;
  organizationId: string;
  organizationName: string;
  locale: string;
  residentName: string;
  guardianName: string | null;
  guardianPhone: string | null;
  guardianEmail: string | null;
  amountMinor: string | null;
  currency: string | null;
  dueOn: string | null;
  leaveStatus: string | null;
  fromNight: string | null;
  toNight: string | null;
  night: string | null;
}

type Channel = Extract<NotificationChannel, "email" | "sms">;

const KEY_PREFIX: Record<GuardianAlertKind, string> = {
  instalment_overdue: "guardian_overdue_v1",
  leave_decided: "guardian_leave_v1",
  absence: "guardian_absent_v1",
};

function localeOf(value: string): NotificationLocale {
  return (LOCALES as readonly string[]).includes(value)
    ? (value as NotificationLocale)
    : "tr";
}

function required(value: string | null, name: string): string {
  if (value === null) throw new Error(`a guardian alert has no ${name}`);
  return value;
}

function render(item: Pending, channel: Channel) {
  const locale = localeOf(item.locale);
  const base = {
    recipientName: item.guardianName ?? undefined,
    residentName: item.residentName,
    organizationName: item.organizationName,
  };
  let templateKey: TemplateKey;
  let rendered;
  switch (item.kind) {
    case "instalment_overdue":
      templateKey = "overdue_instalment_alert";
      rendered = renderMessage(
        templateKey,
        locale,
        {
          ...base,
          audience: "guardian",
          amountMinor: Number(required(item.amountMinor, "amount")),
          currency: required(item.currency, "currency"),
          dueDate: required(item.dueOn, "due date"),
        },
        channel,
      );
      break;
    case "leave_decided":
      templateKey = "guardian_leave_alert";
      rendered = renderMessage(
        templateKey,
        locale,
        {
          ...base,
          decision: item.leaveStatus === "approved" ? "approved" : "declined",
          fromNight: required(item.fromNight, "first night"),
          toNight: required(item.toNight, "last night"),
        },
        channel,
      );
      break;
    case "absence":
      templateKey = "guardian_absence_alert";
      rendered = renderMessage(
        templateKey,
        locale,
        { ...base, night: required(item.night, "night") },
        channel,
      );
      break;
  }
  return { locale, templateKey, rendered };
}

export function createGuardianAlerts(deps: GuardianAlertsDeps) {
  async function organizationsDue(): Promise<string[]> {
    const rows = await deps.db.$queryRaw<{ organizationId: string }[]>`
      select organization_id as "organizationId"
        from app.organizations_with_guardian_alerts_due()
    `;
    return rows.map((row) => row.organizationId);
  }

  async function pendingFor(organizationId: string): Promise<Pending[]> {
    return deps.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        organizationId,
        GUARDIAN_ALERTS_JOB,
      );
      return tx.$queryRaw<Pending[]>`
        select kind,
               subject_id        as "subjectId",
               organization_id   as "organizationId",
               organization_name as "organizationName",
               locale,
               resident_name     as "residentName",
               guardian_name     as "guardianName",
               guardian_phone    as "guardianPhone",
               guardian_email    as "guardianEmail",
               amount_minor::text as "amountMinor",
               currency,
               due_on::text      as "dueOn",
               leave_status      as "leaveStatus",
               from_night::text  as "fromNight",
               to_night::text    as "toNight",
               night::text       as "night"
          from app.guardian_alerts_pending()
      `;
    }, TRANSACTION);
  }

  /**
   * One alert is one transaction: both of a guardian's channels are queued or
   * neither is, so a failure on the second cannot leave a guardian written to
   * by email and never by sms while the alert reads as done.
   */
  async function queueOne(
    item: Pending,
  ): Promise<{ queued: number; alreadyQueued: number }> {
    const channels: [Channel, string][] = [];
    if (item.guardianEmail) channels.push(["email", item.guardianEmail]);
    if (item.guardianPhone) channels.push(["sms", item.guardianPhone]);

    return deps.db.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "select app.set_worker_context($1::uuid, $2)",
        item.organizationId,
        GUARDIAN_ALERTS_JOB,
      );
      let queued = 0;
      let alreadyQueued = 0;
      for (const [channel, address] of channels) {
        const { locale, templateKey, rendered } = render(item, channel);
        const outcome = await enqueueWorkerMessageWithin(tx, {
          organizationId: item.organizationId,
          channel,
          recipient: address,
          locale,
          templateKey,
          subject: rendered.subject,
          bodyText: rendered.bodyText,
          bodyHtml: rendered.bodyHtml,
          idempotencyKey: `${KEY_PREFIX[item.kind]}:${item.subjectId}:${channel}`,
        });
        if (outcome.enqueued) queued += 1;
        else alreadyQueued += 1;
      }
      return { queued, alreadyQueued };
    }, TRANSACTION);
  }

  async function queueDueAlerts(): Promise<GuardianAlertReport> {
    const organizations = await organizationsDue();
    const report: GuardianAlertReport = {
      organizations: organizations.length,
      queued: 0,
      alreadyQueued: 0,
      failures: [],
    };

    // One Organization's failure is recorded and the pass goes on, and so is one
    // alert's inside an Organization: a guardian with an address the renderer
    // cannot use says nothing about the next.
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
          report.failures.push({ organizationId, kind: item.kind, error });
        }
      }
    }
    return report;
  }

  return { queueDueAlerts };
}

export type GuardianAlerts = ReturnType<typeof createGuardianAlerts>;

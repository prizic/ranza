"use client";

import { useState, useTransition } from "react";
import { MailWarning } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  FormError,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import type { CommandOutcome } from "../../../server/feature-command";
import { retryNotificationAction } from "../../../server/notification-queue-actions";
import type { MessageSummary } from "../../../server/notification-queue";

interface NotificationsQueueSectionProps {
  locale: SupportedLocale;
  messages: readonly MessageSummary[];
  /** Whether the viewer holds integrations.manage at this Property. */
  mayRetry: boolean;
  propertyId: string;
  /** The Property's own clock, which "queued" is told in. */
  timeZone: string;
}

const REFUSALS = [
  "not_permitted",
  "not_found",
  "not_dead_letter",
  "suppressed",
  "redacted",
  "exhausted",
] as const;

function refusalKey(reason: string): (typeof REFUSALS)[number] | "other" {
  return (REFUSALS as readonly string[]).includes(reason)
    ? (reason as (typeof REFUSALS)[number])
    : "other";
}

/**
 * The email and text messages the queue stopped trying to send, with a button
 * to send each again (NT-DEF-06).
 *
 * The common action is on the row it is about: one press, no dialog, because
 * sending a message the person already asked to be sent is not a consequential
 * change. A message the database will not put back (an address that bounced, a
 * link that expired) says why in the row, in words, rather than doing nothing.
 */
export function NotificationsQueueSection({
  locale,
  messages,
  mayRetry,
  propertyId,
  timeZone,
}: NotificationsQueueSectionProps) {
  const t = useTranslations("integrations.notificationQueue");
  const [outcomes, setOutcomes] = useState<Record<string, CommandOutcome>>({});
  const [working, setWorking] = useState<string | null>(null);
  const [, startWorking] = useTransition();

  function retry(message: MessageSummary) {
    setWorking(message.id);
    startWorking(async () => {
      const result = await attempt(
        () => retryNotificationAction(locale, propertyId, message.id),
        "integrations.retry_notification_unreachable",
      );
      setOutcomes((held) => ({ ...held, [message.id]: result }));
      setWorking(null);
    });
  }

  const known = (key: string) =>
    (
      [
        "staff_invitation",
        "portal_invitation",
        "password_reset",
        "booking_confirmation",
        "booking_request_received",
        "overdue_instalment_alert",
        "guardian_leave_alert",
        "guardian_absence_alert",
        "inventory_low_stock_alert",
      ] as const
    ).find((template) => template === key);

  return (
    <section
      aria-labelledby="notification-queue-heading"
      className="scroll-mt-4 space-y-4"
      id="undelivered-messages"
    >
      <div className="max-w-prose">
        <h2
          className="flex items-center gap-2 text-step-0 font-semibold"
          id="notification-queue-heading"
        >
          <MailWarning aria-hidden="true" className="size-4 text-primary" />
          {t("heading")}
        </h2>
        <p className="mt-0.5 text-step--1 text-muted-foreground">
          {t("description")}
        </p>
      </div>

      {messages.length === 0 ? (
        <EmptyState
          description={t("emptyDescription")}
          title={t("emptyTitle")}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t("count", { count: messages.length })}
          </p>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.recipient")}</TableHead>
                  <TableHead>{t("columns.message")}</TableHead>
                  <TableHead>{t("columns.attempts")}</TableHead>
                  <TableHead>{t("columns.problem")}</TableHead>
                  <TableHead>{t("columns.queued")}</TableHead>
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {messages.map((message) => {
                  const outcome = outcomes[message.id];
                  const template = known(message.templateKey);
                  return (
                    <TableRow data-testid="undelivered-row" key={message.id}>
                      <TableCell className="font-medium">
                        <span dir="ltr">{message.recipient}</span>
                        <span className="block text-step--1 font-normal text-muted-foreground">
                          {t(
                            `channels.${message.channel === "sms" ? "sms" : "email"}`,
                          )}
                        </span>
                      </TableCell>
                      <TableCell>
                        {template
                          ? t(`templates.${template}`)
                          : message.templateKey}
                      </TableCell>
                      <TableCell>
                        {message.attempts}/{message.maxAttempts}
                      </TableCell>
                      <TableCell className="max-w-xs text-step--1">
                        {message.lastError ?? ""}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatDate(new Date(message.createdAt), locale, {
                          hour: "2-digit",
                          hourCycle: "h23",
                          minute: "2-digit",
                          timeZone,
                        })}
                      </TableCell>
                      <TableCell className="text-end">
                        {mayRetry ? (
                          <Button
                            aria-label={t("retryNamed", {
                              recipient: message.recipient,
                            })}
                            disabled={working === message.id}
                            onClick={() => retry(message)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {working === message.id
                              ? t("retrying")
                              : t("retry")}
                          </Button>
                        ) : null}
                        <div aria-live="polite">
                          {outcome?.status === "refused" ? (
                            <FormError>
                              {t(
                                `outcome.refused.${refusalKey(outcome.reason)}`,
                              )}
                            </FormError>
                          ) : outcome?.status === "error" ? (
                            <FormError>{t("outcome.failed")}</FormError>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}
    </section>
  );
}

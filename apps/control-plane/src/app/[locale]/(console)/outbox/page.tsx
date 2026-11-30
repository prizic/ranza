import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  PageHeader,
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { formatWhen } from "../../../../lib/format";
import { pageOf, queryString } from "../../../../lib/search-params";
import { catalogue } from "../../../../server/catalogue";
import { loadDeadLetters } from "../../../../server/operator-reads";
import { mayDoAction } from "../../../../server/permissions";
import { requireOperator } from "../../../../server/viewer";
import { Pagination } from "../pagination";
import { ReplayDialog } from "./replay-dialog";

const PAGE_SIZE = 25;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("outboxTitle") };
}

/**
 * The events the queue gave up on. Only each payload's SHAPE is shown — how many
 * fields and how many bytes — because a payload belongs to an Organization's
 * guests and the operator's job is to get the event handled, not to read it.
 * The last error is the worker's own text, cut short by the database.
 */
export default async function OutboxPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireOperator(locale);
  const page = pageOf((await searchParams).page);
  const { deadLetters, total } = await loadDeadLetters(viewer, {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const mayReplay = mayDoAction(viewer.operator.role, "replayDeadLetter");
  const base = localizeHref(locale, "outbox");

  return (
    <div className="grid gap-6 pt-6">
      <PageHeader>
        <p className="max-w-prose text-muted-foreground">
          {t("outboxSummary")}
        </p>
      </PageHeader>

      {deadLetters.length === 0 ? (
        <p className="py-8 text-muted-foreground">{t("outboxEmpty")}</p>
      ) : (
        <Table>
          <TableCaption className="sr-only">
            {t("deadLettersCaption")}
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>{t("colEvent")}</TableHead>
              <TableHead>{t("colOrganization")}</TableHead>
              <TableHead className="text-end">{t("colAttempts")}</TableHead>
              <TableHead>{t("colLastError")}</TableHead>
              <TableHead>{t("colGaveUp")}</TableHead>
              <TableHead>{t("colPayload")}</TableHead>
              {mayReplay ? (
                <TableHead>
                  <span className="sr-only">{t("replay")}</span>
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {deadLetters.map((letter) => (
              <TableRow key={letter.eventId}>
                <TableCell>
                  <code dir="ltr">{letter.eventType}</code>
                </TableCell>
                <TableCell>{letter.organizationName ?? "—"}</TableCell>
                <TableCell className="text-end tabular-nums">
                  {letter.attempts}
                </TableCell>
                <TableCell className="max-w-xs break-words whitespace-normal text-muted-foreground">
                  {letter.lastError ?? "—"}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatWhen(letter.deadAt, locale)}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {t("payloadShape", {
                    count: letter.payloadKeys.length,
                    bytes: letter.payloadBytes,
                  })}
                </TableCell>
                {mayReplay ? (
                  <TableCell>
                    <ReplayDialog
                      eventId={letter.eventId}
                      eventType={letter.eventType}
                      reasonMax={catalogue.reasonMax}
                      reasonMin={catalogue.reasonMin}
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Pagination
        hrefFor={(target) =>
          `${base}${queryString({ page: target > 1 ? target : undefined })}`
        }
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
      />
    </div>
  );
}

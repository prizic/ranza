import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { calendarDay, formatMoney, isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@ranza/ui";
import { formatDay, formatMoment } from "../../../../lib/format";
import type { PaymentMethod } from "../../../../messages";
import {
  readInstalments,
  readStatement,
} from "../../../../server/self-service";
import { leadStay, requireViewer } from "../../../../server/viewer";
import { PrintButton } from "./print-button";

/**
 * The Resident's statement of account: every line of their Folio with the
 * balance after it, and the payment plan with where each instalment stands
 * (PS-S3-*).
 *
 * Only where billing is held (`offers.folio`). A line is named from what the
 * system knows of it — its kind, its source, how it was paid, which instalment
 * it was for — and never from the description the desk typed, which can say what
 * happened in a room (PS-S1-05). Money is minor units as strings, formatted at
 * the moment of display and never parsed into a fraction; a payment and a
 * correction are negative and are shown with their sign, because on a statement
 * the sign is the meaning.
 *
 * The page is meant to be printed: the shell, the bar and the button are not on
 * the paper, which carries its own heading — the Property, the room and the day
 * it was printed — so a PDF saved from it says whose statement it is.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("pages.folio") };
}

const PAYMENT_METHODS: ReadonlySet<string> = new Set<PaymentMethod>([
  "cash",
  "card",
  "bank_transfer",
  "other",
]);

function direction(minor: number): "owed" | "credit" | "settled" {
  return minor > 0 ? "owed" : minor < 0 ? "credit" : "settled";
}

export default async function FolioPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const stay = await leadStay();
  if (!stay || !stay.offers.folio) notFound();
  const [lines, instalments] = await Promise.all([
    readStatement(viewer, stay.stayId),
    readInstalments(viewer, stay.stayId),
  ]);

  if (lines.length === 0 && instalments.length === 0) {
    return (
      <EmptyState
        description={t("folio.empty.description")}
        title={t("folio.empty.title")}
      />
    );
  }

  const today = formatDay(calendarDay(stay.timezone), locale, {
    month: "long",
  });
  const last = lines.at(-1);
  const balance = last ? Number(last.runningBalanceMinor) : null;
  const money = (minor: string, currency: string) =>
    formatMoney(Number(minor), currency, locale);

  const lineLabel = (line: (typeof lines)[number]): string => {
    switch (line.kind) {
      case "charge":
        if (line.source === "room_night") return t("folio.line.roomNight");
        if (
          line.source === "instalment" &&
          line.instalmentNumber !== null &&
          line.instalmentsTotal !== null
        ) {
          return t("folio.line.instalment", {
            number: line.instalmentNumber,
            total: line.instalmentsTotal,
          });
        }
        return t("folio.line.charge");
      case "payment":
        return line.paymentMethod !== null &&
          PAYMENT_METHODS.has(line.paymentMethod)
          ? t("folio.line.paymentBy", {
              method: t(
                `folio.line.method.${line.paymentMethod as PaymentMethod}`,
              ),
            })
          : t("folio.line.payment");
      case "reversal":
        return t("folio.line.correction");
      default:
        return t("folio.line.other");
    }
  };

  return (
    <div className="max-w-2xl pb-6">
      <header className="mb-8 hidden border-b border-black pb-4 print:block">
        <h1 className="text-2xl font-medium">{t("folio.statementHeading")}</h1>
        <p className="mt-1">
          {stay.propertyName} · {stay.roomName ?? stay.unitName}
        </p>
        <p className="text-sm">{t("folio.printedOn", { date: today })}</p>
      </header>

      <div className="flex flex-wrap items-end justify-between gap-6">
        {balance !== null && last ? (
          <div data-testid="folio-balance">
            <p className="text-step--1 text-muted-foreground">
              {t("myStay.balance")}
            </p>
            <p className="mt-1 text-[clamp(2.25rem,10vw,3.5rem)] leading-tight font-light tabular-nums">
              {formatMoney(Math.abs(balance), last.currency, locale)}
            </p>
            <p className="mt-1 text-step-0 font-medium">
              {t(`myStay.${direction(balance)}`)}
            </p>
          </div>
        ) : (
          <div />
        )}
        <PrintButton label={t("folio.print")} />
      </div>

      <section aria-labelledby="statement-heading" className="mt-12">
        <h2 className="text-step-1 font-normal" id="statement-heading">
          {t("folio.statementHeading")}
        </h2>
        {lines.length === 0 ? (
          <p className="mt-3 text-muted-foreground">{t("folio.noLines")}</p>
        ) : (
          <ol
            className="m-0 mt-2 list-none border-t border-border p-0"
            data-testid="folio-lines"
          >
            {lines.map((line) => (
              <li
                className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b border-border py-3"
                key={line.lineId}
              >
                <p className="text-step-0 font-medium">{lineLabel(line)}</p>
                <p className="text-end text-step-0 tabular-nums">
                  {money(line.amountMinor, line.currency)}
                </p>
                <p className="text-step--1 text-muted-foreground">
                  {line.businessDate === null ? (
                    <time dateTime={line.postedAt}>
                      {formatMoment(line.postedAt, locale, stay.timezone)}
                    </time>
                  ) : (
                    <time dateTime={line.businessDate}>
                      {formatDay(line.businessDate, locale)}
                    </time>
                  )}
                </p>
                <p className="text-end text-step--1 text-muted-foreground tabular-nums">
                  {t("folio.balanceAfter", {
                    amount: money(line.runningBalanceMinor, line.currency),
                  })}
                </p>
              </li>
            ))}
          </ol>
        )}
        {last?.folioStatus === "closed" ? (
          <p className="mt-3 text-step--1 text-muted-foreground">
            {t("folio.closed")}
          </p>
        ) : null}
      </section>

      {instalments.length > 0 ? (
        <section
          aria-labelledby="schedule-heading"
          className="mt-12 break-inside-avoid"
        >
          <h2 className="text-step-1 font-normal" id="schedule-heading">
            {t("folio.schedule.heading")}
          </h2>
          <ol
            className="m-0 mt-2 list-none border-t border-border p-0"
            data-testid="folio-instalments"
          >
            {instalments.map((row) => (
              <li
                className={`grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 border-b border-border py-3 ${
                  row.state === "overdue"
                    ? "border-s-4 border-s-warning ps-3"
                    : ""
                }`}
                data-state={row.state}
                key={row.number}
              >
                <p className="text-step-0 font-medium">
                  {t("folio.schedule.position", {
                    number: row.number,
                    total: row.of,
                  })}
                </p>
                <p className="text-end text-step-0 tabular-nums">
                  {money(row.amountMinor, row.currency)}
                </p>
                <p className="text-step--1 text-muted-foreground">
                  <time dateTime={row.dueOn}>
                    {t("folio.schedule.dueOn", {
                      date: formatDay(row.dueOn, locale),
                    })}
                  </time>
                </p>
                <p
                  className={`text-end text-step--1 ${
                    row.state === "overdue"
                      ? "font-semibold text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  {t(`folio.schedule.state.${row.state}`)}
                </p>
                {Number(row.paidMinor) > 0 && row.state !== "paid" ? (
                  <p className="col-span-2 text-step--1 text-muted-foreground tabular-nums">
                    {t("folio.schedule.paid", {
                      amount: money(row.paidMinor, row.currency),
                    })}
                    {" · "}
                    {t("folio.schedule.outstanding", {
                      amount: money(row.outstandingMinor, row.currency),
                    })}
                  </p>
                ) : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

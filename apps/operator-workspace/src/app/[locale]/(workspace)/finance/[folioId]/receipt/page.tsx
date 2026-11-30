import { notFound } from "next/navigation";
import { formatDate, formatMoney, isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  receiptLines,
  receiptTotals,
} from "../../../../../../features/finance/receipt";
import { PrintButton } from "../../../../../../features/finance/components/print-button";
import { receiptOf } from "../../../../../../server/billing-reads";
import {
  folio,
  requireViewer,
  screenProperties,
} from "../../../../../../server/viewer";
import { gateOf } from "../../../../../../lib/screens";

/**
 * A Folio's receipt, numbered and printable (ADR 0072).
 *
 * Reading it issues the number when the Folio has none, and asking again with
 * nothing new posted returns the same one, so a reload or a second print never
 * burns a number. The number is the database's: per Property and year, without
 * gaps. The page is plain and prints on its own through print styles, with the
 * workspace's chrome covered, so the paper holds the receipt and nothing else.
 */
export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ locale: string; folioId: string }>;
}) {
  const { locale, folioId } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireViewer(locale);

  const detail = await folio(folioId);
  if (!detail) notFound();
  const receipt = await receiptOf(folioId);
  if (!receipt) notFound();

  const t = await getTranslations();
  const b = await getTranslations("billing");
  const property = (await screenProperties(gateOf("finance"))).find(
    (candidate) => candidate.propertyId === detail.propertyId,
  );
  const lines = receiptLines(detail.lines);
  const totals = receiptTotals(detail.lines);
  const money = (minor: number) => formatMoney(minor, detail.currency, locale);
  const issued = formatDate(
    receipt.issuedAt,
    locale,
    property ? { timeZone: property.timezone } : {},
  );
  const payer =
    detail.billingPartyName ?? (detail.guestName || detail.unitName);

  return (
    <article
      className="mt-6 max-w-3xl bg-background print:fixed print:inset-0 print:z-50 print:m-0 print:max-w-none print:overflow-auto print:bg-white print:p-10 print:text-black"
      data-testid="receipt"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-step--1 text-muted-foreground">
            <bdi>{property?.propertyName ?? ""}</bdi>
          </p>
          <h2 className="mt-1 text-step-2 font-semibold">
            {b("receipt.title")}
          </h2>
          <p className="mt-1 font-mono text-sm" data-testid="receipt-number">
            {b("receipt.number")} <bdi>{receipt.receiptNumber}</bdi>
          </p>
        </div>
        <PrintButton label={b("receipt.print")} />
      </div>

      <dl className="mt-6 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{b("receipt.billedTo")}</dt>
          <dd>
            <bdi>{payer}</bdi>
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{b("receipt.issued")}</dt>
          <dd>{issued}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{b("receipt.room")}</dt>
          <dd>
            <bdi>{detail.unitName}</bdi>
          </dd>
        </div>
        {detail.reference ? (
          <div>
            <dt className="text-muted-foreground">{t("reservation")}</dt>
            <dd>
              <bdi>{detail.reference}</bdi>
            </dd>
          </div>
        ) : null}
      </dl>

      <table className="mt-8 w-full text-sm">
        <caption className="sr-only">{t("folioLines")}</caption>
        <thead>
          <tr className="border-b text-start text-muted-foreground">
            <th className="py-2 text-start font-normal">{t("description")}</th>
            <th className="py-2 text-end font-normal">{t("amount")}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr className="border-b" key={line.lineId}>
              <td className="py-2">
                <bdi>{line.description}</bdi>
                {line.lineType !== "charge" && line.lineType !== "payment" ? (
                  <span className="ms-2 text-muted-foreground">
                    {b(`lineTypes.${line.lineType}`)}
                  </span>
                ) : null}
              </td>
              <td className="py-2 text-end tabular-nums">
                {money(line.amountMinor)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl
        className="mt-6 ms-auto grid max-w-xs gap-y-1 text-sm"
        data-testid="receipt-totals"
      >
        <Row label={b("receipt.charges")} value={money(totals.chargesMinor)} />
        {totals.taxMinor !== 0 ? (
          <Row label={b("receipt.tax")} value={money(totals.taxMinor)} />
        ) : null}
        {totals.discountsMinor !== 0 ? (
          <Row
            label={b("receipt.discounts")}
            value={money(totals.discountsMinor)}
          />
        ) : null}
        <Row label={b("receipt.paid")} value={money(totals.paidMinor)} />
        {totals.refundedMinor !== 0 ? (
          <Row
            label={b("receipt.refunded")}
            value={money(totals.refundedMinor)}
          />
        ) : null}
        <div className="flex justify-between border-t pt-2 text-base font-semibold">
          <dt>{b("receipt.balance")}</dt>
          <dd className="tabular-nums">{money(detail.balanceMinor)}</dd>
        </div>
      </dl>
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}

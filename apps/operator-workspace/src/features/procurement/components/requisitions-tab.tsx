"use client";

import { useTranslations } from "next-intl";
import type {
  ProcurementAccess,
  RequisitionSummary,
} from "@ranza/adapter-procurement";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import { requisitionAction } from "../../../server/procurement";
import { formatQuantity } from "../../../lib/quantity";
import { InlineAction } from "./shared";

export type RequisitionDialogRequest =
  | { type: "new-requisition" }
  | { type: "requisition-reject"; requisition: RequisitionSummary }
  | { type: "requisition-convert"; requisition: RequisitionSummary };

/** What the request would cost at the estimates it was raised with. */
function estimate(requisition: RequisitionSummary): number {
  let sum = 0n;
  for (const line of requisition.lines) {
    sum +=
      (BigInt(line.quantityMilli) * BigInt(line.estimatedUnitPriceMinor) +
        500n) /
      1000n;
  }
  return Number(sum);
}

/**
 * Requests to buy, and where each stands: raised, waiting for a decision,
 * approved and ready to become an order, or turned down with a reason. The next
 * step is on the row; approving a request and making an order from it are two
 * presses, and nothing is retyped between them.
 */
export function RequisitionsTab({
  requisitions,
  access,
  locale,
  hasItems,
  onOpen,
  onNotice,
}: {
  requisitions: readonly RequisitionSummary[];
  access: ProcurementAccess;
  locale: SupportedLocale;
  hasItems: boolean;
  onOpen: (request: RequisitionDialogRequest) => void;
  onNotice: (message: string) => void;
}) {
  const t = useTranslations("procurement");
  const words = useTranslations("procurement.status.requisition");

  const raise = access.mayManage ? (
    <Button onClick={() => onOpen({ type: "new-requisition" })}>
      {t("requisitions.newRequisition")}
    </Button>
  ) : null;

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="ms-auto">{raise}</div>
      </div>
      {access.mayManage && !hasItems ? (
        <p className="text-step--1 text-muted-foreground">
          {t("requisitions.needsItems")}
        </p>
      ) : null}
      {requisitions.length === 0 ? (
        <EmptyState
          action={raise}
          description={t("requisitions.emptyDescription")}
          title={t("requisitions.emptyTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("requisitions.number")}</TableHead>
              <TableHead>{t("requisitions.requestedBy")}</TableHead>
              <TableHead>{t("requisitions.lines")}</TableHead>
              <TableHead className="text-end">
                {t("requisitions.estimate")}
              </TableHead>
              <TableHead>{t("requisitions.status")}</TableHead>
              <TableHead>
                <span className="sr-only">{t("orders.actions")}</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {requisitions.map((requisition) => {
              const label = (name: string) =>
                `${name}: ${requisition.requisitionNumber}`;
              const fields = { requisitionId: requisition.id };
              return (
                <TableRow
                  className={
                    requisition.status === "rejected" ||
                    requisition.status === "converted"
                      ? "text-muted-foreground"
                      : undefined
                  }
                  key={requisition.id}
                >
                  <TableCell className="whitespace-nowrap font-medium tabular-nums">
                    {requisition.requisitionNumber}
                    {requisition.neededBy ? (
                      <span className="block text-step--1 font-normal text-muted-foreground">
                        {t("requisitions.needed")}:{" "}
                        {formatDate(
                          new Date(`${requisition.neededBy}T00:00:00Z`),
                          locale,
                          { timeZone: "UTC" },
                        )}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>{requisition.requestedByEmail ?? ""}</TableCell>
                  <TableCell>
                    <ul className="m-0 grid list-none gap-0.5 p-0 text-sm">
                      {requisition.lines.map((line) => (
                        <li className="tabular-nums" key={line.id}>
                          {line.description || line.sku}:{" "}
                          {formatQuantity(line.quantityMilli, locale)}
                          {line.itemId === null ? (
                            <span className="text-muted-foreground">
                              {" "}
                              · {t("requisitions.describedOnly")}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-end tabular-nums">
                    {formatMoney(
                      estimate(requisition),
                      requisition.currency,
                      locale,
                    )}
                  </TableCell>
                  <TableCell>
                    {words(requisition.status)}
                    {requisition.decisionReason ? (
                      <span className="block text-step--1 text-muted-foreground">
                        {t("requisitions.decisionReason", {
                          reason: requisition.decisionReason,
                        })}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-start justify-end gap-2">
                      {access.mayManage && requisition.status === "draft" ? (
                        <InlineAction
                          action={requisitionAction}
                          ariaLabel={label(t("requisitions.submit"))}
                          fields={{ ...fields, kind: "submit" }}
                          label={t("requisitions.submit")}
                          locale={locale}
                          onDone={() => onNotice(t("done"))}
                          variant="default"
                        />
                      ) : null}
                      {access.mayApprove &&
                      requisition.status === "submitted" ? (
                        <>
                          <InlineAction
                            action={requisitionAction}
                            ariaLabel={label(t("requisitions.approve"))}
                            fields={{ ...fields, kind: "approve" }}
                            label={t("requisitions.approve")}
                            locale={locale}
                            onDone={() => onNotice(t("done"))}
                            variant="default"
                          />
                          <Button
                            aria-label={label(t("requisitions.reject"))}
                            onClick={() =>
                              onOpen({
                                type: "requisition-reject",
                                requisition,
                              })
                            }
                            size="sm"
                            variant="outline"
                          >
                            {t("requisitions.reject")}
                          </Button>
                        </>
                      ) : null}
                      {access.mayManage && requisition.status === "approved" ? (
                        <Button
                          aria-label={label(t("requisitions.convert"))}
                          onClick={() =>
                            onOpen({ type: "requisition-convert", requisition })
                          }
                          size="sm"
                        >
                          {t("requisitions.convert")}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

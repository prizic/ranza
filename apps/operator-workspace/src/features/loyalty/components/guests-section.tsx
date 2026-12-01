"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatDate, formatNumber, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  ChoiceGroup,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import type { CommandOutcome } from "../../../server/feature-command";
import { recordPointsAction } from "../../../server/loyalty-actions";
import type { GuestBalance, LedgerEntry } from "../../../server/loyalty";
import { ENTRY_KINDS, type EntryKind } from "../types";
import { wholeNumberOf } from "../../../lib/whole-number";
import { loyaltyHref } from "../query";
import { OutcomeError } from "./outcome-error";

interface GuestsSectionProps {
  /** The Guest whose history is open, with the balance when the list shows them. */
  chosen: {
    guestId: string;
    fullName: string | null;
    balance: number | null;
  } | null;
  balances: readonly GuestBalance[];
  /** The read stopped at its limit: this is the first of more, not the whole. */
  balancesCapped: boolean;
  ledger: readonly LedgerEntry[];
  ledgerCapped: boolean;
  locale: SupportedLocale;
  mayManage: boolean;
  propertyId: string;
  query: string;
  route: string;
}

interface Recording {
  guestId: string;
  fullName: string | null;
  balance: number | null;
}

export function GuestsSection({
  chosen,
  balances,
  balancesCapped,
  ledger,
  ledgerCapped,
  locale,
  mayManage,
  propertyId,
  query,
  route,
}: GuestsSectionProps) {
  const t = useTranslations("loyalty.guests");
  const [recording, setRecording] = useState<Recording | null>(null);

  return (
    <section
      aria-labelledby="loyalty-guests"
      className="scroll-mt-4 space-y-3"
      id="guests"
    >
      <div>
        <h2 className="text-step-1 font-semibold" id="loyalty-guests">
          {t("heading")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>

      <form
        action={route}
        className="flex flex-wrap items-end gap-2"
        method="get"
        role="search"
      >
        <input name="property" type="hidden" value={propertyId} />
        <div className="grid gap-1.5">
          <label className="text-sm font-medium" htmlFor="loyalty-guest-search">
            {t("searchLabel")}
          </label>
          <Input
            autoComplete="off"
            className="w-64 max-w-full"
            defaultValue={query}
            id="loyalty-guest-search"
            maxLength={80}
            name="q"
            placeholder={t("searchPlaceholder")}
            type="search"
          />
        </div>
        <Button type="submit" variant="outline">
          <Search aria-hidden="true" className="size-4" />
          {t("search")}
        </Button>
        {query ? (
          <Button asChild variant="ghost">
            <Link href={loyaltyHref(route, propertyId)} prefetch={false}>
              {t("clearSearch")}
            </Link>
          </Button>
        ) : null}
      </form>

      {balances.length === 0 ? (
        <EmptyState
          description={query ? t("noMatchDescription") : t("emptyDescription")}
          title={query ? t("noMatchTitle", { query }) : t("emptyTitle")}
        />
      ) : (
        <>
          <p className="text-step--1 text-muted-foreground" role="status">
            {balancesCapped
              ? t("firstOnly", { count: balances.length })
              : t("count", { count: balances.length })}
          </p>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.guest")}</TableHead>
                  <TableHead>{t("columns.tier")}</TableHead>
                  <TableHead className="text-end">
                    {t("columns.balance")}
                  </TableHead>
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {balances.map((row) => (
                  <TableRow
                    data-state={
                      chosen?.guestId === row.guestId ? "selected" : undefined
                    }
                    key={row.guestId}
                  >
                    <TableCell className="font-medium">
                      {row.fullName}
                    </TableCell>
                    <TableCell>{row.tierName ?? t("noTier")}</TableCell>
                    <TableCell className="text-end tabular-nums">
                      {formatNumber(row.balance, locale)}
                    </TableCell>
                    <TableCell className="text-end whitespace-nowrap">
                      <Button asChild size="sm" variant="ghost">
                        <Link
                          aria-label={t("historyOf", { name: row.fullName })}
                          href={`${loyaltyHref(route, propertyId, {
                            q: query,
                            guest: row.guestId,
                          })}#guest-history`}
                          prefetch={false}
                        >
                          {t("history")}
                        </Link>
                      </Button>
                      {mayManage ? (
                        <Button
                          aria-label={t("recordFor", { name: row.fullName })}
                          onClick={() =>
                            setRecording({
                              guestId: row.guestId,
                              fullName: row.fullName,
                              balance: row.balance,
                            })
                          }
                          size="sm"
                          type="button"
                          variant="ghost"
                        >
                          {t("record")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {chosen ? (
        <section
          aria-labelledby="guest-history-heading"
          className="scroll-mt-4 space-y-3 border-t pt-4"
          id="guest-history"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3
                className="text-step-0 font-semibold"
                id="guest-history-heading"
              >
                {chosen.fullName
                  ? t("historyHeading", { name: chosen.fullName })
                  : t("historyHeadingUnnamed")}
              </h3>
              {chosen.balance !== null ? (
                <p className="text-sm text-muted-foreground">
                  {t("balanceNow", {
                    points: formatNumber(chosen.balance, locale),
                  })}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {mayManage ? (
                <Button
                  onClick={() => setRecording(chosen)}
                  type="button"
                  variant="outline"
                >
                  <Plus aria-hidden="true" className="size-4" />
                  {t("record")}
                </Button>
              ) : null}
              <Button asChild variant="ghost">
                <Link
                  href={loyaltyHref(route, propertyId, { q: query })}
                  prefetch={false}
                >
                  {t("hideHistory")}
                </Link>
              </Button>
            </div>
          </div>
          {ledger.length === 0 ? (
            <EmptyState
              description={
                mayManage
                  ? t("historyEmptyDescription")
                  : t("historyEmptyReadOnly")
              }
              title={t("historyEmptyTitle")}
            />
          ) : (
            <>
              {ledgerCapped ? (
                <p className="text-step--1 text-muted-foreground">
                  {t("historyLatest", { count: ledger.length })}
                </p>
              ) : null}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("historyColumns.when")}</TableHead>
                      <TableHead>{t("historyColumns.kind")}</TableHead>
                      <TableHead className="text-end">
                        {t("historyColumns.points")}
                      </TableHead>
                      <TableHead>{t("historyColumns.reason")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ledger.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(new Date(entry.createdAt), locale, {
                            hour: "2-digit",
                            minute: "2-digit",
                            hourCycle: "h23",
                          })}
                        </TableCell>
                        <TableCell>{t(`kinds.${entry.entryKind}`)}</TableCell>
                        <TableCell className="text-end tabular-nums">
                          <bdi>
                            {formatNumber(entry.pointsDelta, locale, {
                              signDisplay: "exceptZero",
                            })}
                          </bdi>
                        </TableCell>
                        <TableCell>{entry.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </section>
      ) : null}

      {recording ? (
        <PointsDialog
          guest={recording}
          locale={locale}
          onClose={() => setRecording(null)}
          propertyId={propertyId}
        />
      ) : null}
    </section>
  );
}

function PointsDialog({
  guest,
  locale,
  onClose,
  propertyId,
}: {
  guest: Recording;
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
}) {
  const t = useTranslations("loyalty.guests");
  // Made when the form opens, so a second press of the same button is the same
  // entry and a retry after a lost answer cannot add the points twice.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [entryKind, setEntryKind] = useState<EntryKind>("earn");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  const typed = wholeNumberOf(points);
  const valid =
    typed !== null && typed !== 0 && (entryKind === "adjust" || typed > 0);
  const delta = !valid ? null : entryKind === "redeem" ? -typed : typed;
  const after =
    delta !== null && guest.balance !== null ? guest.balance + delta : null;
  const ready = valid && reason.trim() !== "";

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || typed === null) return;
    startWorking(async () => {
      const result = await attempt(
        () =>
          recordPointsAction(locale, propertyId, {
            guestId: guest.guestId,
            entryKind,
            points: typed,
            reason: reason.trim(),
            idempotencyKey,
          }),
        "loyalty.record_points_unreachable",
      );
      if (result.status === "done") {
        onClose();
        return;
      }
      setOutcome(result);
    });
  }

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submit}>
          <DialogMasthead
            eyebrow={t("recordTitle")}
            heading={guest.fullName ?? t("recordHeadingUnnamed")}
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("recordDescription")}
            </DialogDescription>
            <DialogSection titleId="points-kind-title" title={t("kindLabel")}>
              <ChoiceGroup
                labelledBy="points-kind-title"
                name="entryKind"
                onChange={(value) => {
                  setEntryKind(
                    ENTRY_KINDS.find((kind) => kind === value) ?? "earn",
                  );
                  setOutcome({ status: "idle" });
                }}
                options={ENTRY_KINDS.map((kind) => ({
                  label: t(`kinds.${kind}`),
                  value: kind,
                }))}
                value={entryKind}
              />
            </DialogSection>
            <DialogSection
              hint={
                entryKind === "adjust" ? t("pointsHintAdjust") : t("pointsHint")
              }
              labelFor="points-amount"
              title={t("pointsLabel")}
            >
              <Input
                aria-describedby="points-amount-hint"
                autoComplete="off"
                className={fieldClassName}
                id="points-amount"
                inputMode="numeric"
                onChange={(event) => {
                  setPoints(event.target.value);
                  setOutcome({ status: "idle" });
                }}
                required
                value={points}
              />
              {after !== null ? (
                <p className="m-0 text-sm" role="status">
                  {t("balanceAfter", {
                    points: formatNumber(after, locale),
                  })}
                </p>
              ) : null}
            </DialogSection>
            <DialogSection
              hint={t("reasonHint")}
              labelFor="points-reason"
              title={t("reasonLabel")}
            >
              <Input
                aria-describedby="points-reason-hint"
                autoComplete="off"
                className={fieldClassName}
                id="points-reason"
                maxLength={200}
                onChange={(event) => {
                  setReason(event.target.value);
                  setOutcome({ status: "idle" });
                }}
                required
                value={reason}
              />
            </DialogSection>
            <div aria-live="polite">
              <OutcomeError outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions hint={ready ? null : t("recordMissing")}>
            <CancelButton disabled={pending} onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending ? t("recording") : t("recordSubmit")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

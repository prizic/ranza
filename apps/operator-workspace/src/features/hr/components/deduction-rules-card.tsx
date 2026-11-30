"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Card,
  CardContent,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogNotice,
  DialogSection,
  EmptyState,
  FormError,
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
import { Plus, TriangleAlert, X } from "lucide-react";
import { toMinorUnits, toTypedAmount } from "../../../lib/amount";
import { reviseDeductionRuleAction } from "../../../server/hr";
import type { DeductionRuleRecord } from "../../../server/viewer";
import { percentOf, ppmOfTyped, typedPercent } from "../ppm";
import { useOutcomeText } from "./outcome-text";

interface DeductionRulesCardProps {
  rules: readonly DeductionRuleRecord[];
  /** False when the viewer does not reach the whole Organization. */
  readable: boolean;
  canEdit: boolean;
  locale: SupportedLocale;
  propertyId: string;
  /** The Property's own calendar date, `YYYY-MM-DD`. */
  today: string;
}

interface BracketDraft {
  upTo: string;
  rate: string;
}

type RuleState = "inForce" | "ended" | "upcoming";

function stateOf(rule: DeductionRuleRecord, today: string): RuleState {
  if (rule.effectiveFrom > today) return "upcoming";
  if (rule.effectiveTo !== null && rule.effectiveTo < today) return "ended";
  return "inForce";
}

function nextDay(day: string): string {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export function DeductionRulesCard({
  rules,
  readable,
  canEdit,
  locale,
  propertyId,
  today,
}: DeductionRulesCardProps) {
  const t = useTranslations("hrProduction.rules");
  const all = useTranslations();
  const outcomeText = useOutcomeText();
  const [isPending, startTransition] = useTransition();
  const [editing, setEditing] = useState<DeductionRuleRecord | null>(null);
  const [effectiveFrom, setEffectiveFrom] = useState(today);
  const [rate, setRate] = useState("");
  const [ceiling, setCeiling] = useState("");
  const [flat, setFlat] = useState("");
  const [brackets, setBrackets] = useState<BracketDraft[]>([]);
  const [message, setMessage] = useState<string | null>(null);

  if (!readable && rules.length === 0) {
    return (
      <EmptyState
        title={t("deniedTitle")}
        description={t("deniedDescription")}
      />
    );
  }

  const day = (value: string) =>
    formatDate(new Date(`${value}T00:00:00Z`), locale, { timeZone: "UTC" });

  const open = (rule: DeductionRuleRecord) => {
    setMessage(null);
    setEditing(rule);
    setEffectiveFrom(
      [today, nextDay(rule.effectiveFrom)].sort().at(-1) ?? today,
    );
    setRate(rule.ratePpm === null ? "" : typedPercent(rule.ratePpm));
    setCeiling(
      rule.ceilingMinor === null
        ? ""
        : toTypedAmount(rule.ceilingMinor, rule.currency),
    );
    setFlat(
      rule.flatMinor === null
        ? ""
        : toTypedAmount(rule.flatMinor, rule.currency),
    );
    setBrackets(
      (rule.brackets ?? []).map((band) => ({
        upTo:
          band.upToMinor === null
            ? ""
            : toTypedAmount(band.upToMinor, rule.currency),
        rate: typedPercent(band.ratePpm),
      })),
    );
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const currency = editing.currency;
    setMessage(null);

    const ceilingMinor =
      ceiling.trim() === "" ? null : toMinorUnits(ceiling, currency, locale);
    const ratePpm = ppmOfTyped(rate);
    const flatMinor = toMinorUnits(flat, currency, locale);
    const bands = brackets.map((band, index) => ({
      upToMinor:
        index === brackets.length - 1
          ? null
          : toMinorUnits(band.upTo, currency, locale),
      ratePpm: ppmOfTyped(band.rate),
    }));
    const unreadable =
      (ceiling.trim() !== "" && ceilingMinor === null) ||
      (editing.ruleType === "percentage_ppm" && ratePpm === null) ||
      (editing.ruleType === "flat_minor" && flatMinor === null) ||
      (editing.ruleType === "progressive_brackets" &&
        bands.some(
          (band, index) =>
            band.ratePpm === null ||
            (index < bands.length - 1 && band.upToMinor === null),
        ));
    if (unreadable) {
      setMessage(all("hr.outcomes.invalid.rule"));
      return;
    }

    startTransition(async () => {
      const outcome = await reviseDeductionRuleAction(locale, propertyId, {
        ruleId: editing.id,
        effectiveFrom,
        ...(editing.ruleType === "percentage_ppm" ? { ratePpm } : {}),
        ...(editing.ruleType === "flat_minor" ? { flatMinor } : {}),
        ...(editing.ruleType === "progressive_brackets"
          ? {
              brackets: bands.map((band) => ({
                upToMinor: band.upToMinor,
                ratePpm: band.ratePpm ?? 0,
              })),
            }
          : {}),
        ceilingMinor:
          editing.ruleType === "progressive_brackets" ? null : ceilingMinor,
      });
      if (outcome.status === "done") {
        setEditing(null);
      } else {
        setMessage(outcomeText(outcome));
      }
    });
  };

  const rateText = (rule: DeductionRuleRecord) => {
    if (rule.ruleType === "percentage_ppm") {
      return rule.ratePpm === null ? "" : percentOf(rule.ratePpm);
    }
    if (rule.ruleType === "flat_minor") {
      return t("flat", {
        amount: formatMoney(rule.flatMinor ?? 0, rule.currency, locale),
      });
    }
    return t("progressive", { count: rule.brackets?.length ?? 0 });
  };

  return (
    <>
      <Card className="border-border">
        <CardContent className="space-y-3 p-4">
          <p className="m-0 text-step--1 text-muted-foreground">{t("intro")}</p>
          <div
            role="note"
            className="flex items-start gap-2 rounded-md border border-border bg-muted/40 p-3 text-step--1"
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            <p className="m-0 text-muted-foreground">{t("unverified")}</p>
          </div>

          {rules.length === 0 ? (
            <EmptyState title={t("title")} description={t("empty")} />
          ) : (
            <div className="overflow-x-auto">
              <Table data-testid="deduction-rules">
                <TableHeader>
                  <TableRow className="border-border">
                    <TableHead>{t("columns.rule")}</TableHead>
                    <TableHead className="text-end">
                      {t("columns.rate")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("columns.ceiling")}
                    </TableHead>
                    <TableHead>{t("columns.from")}</TableHead>
                    <TableHead>{t("columns.to")}</TableHead>
                    <TableHead>{t("columns.state")}</TableHead>
                    <TableHead className="w-24">
                      <span className="sr-only">
                        {all("hr.payroll.actions")}
                      </span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rules.map((rule) => {
                    const state = stateOf(rule, today);
                    const name = t(`codes.${rule.code}`);
                    return (
                      <TableRow
                        className="border-border"
                        data-code={rule.code}
                        data-state={state}
                        key={rule.id}
                      >
                        <TableCell className="p-3">
                          <div className="text-step--1 font-medium text-foreground">
                            {name}
                          </div>
                          <div className="font-mono text-step--2 text-muted-foreground">
                            {rule.currency}
                            {rule.isEmployerCost
                              ? ` · ${t("employerTag")}`
                              : ""}
                          </div>
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1">
                          {rateText(rule)}
                        </TableCell>
                        <TableCell className="text-end font-mono text-step--1 text-muted-foreground">
                          {rule.ceilingMinor === null
                            ? t("noCeiling")
                            : formatMoney(
                                rule.ceilingMinor,
                                rule.currency,
                                locale,
                              )}
                        </TableCell>
                        <TableCell className="text-step--1">
                          {day(rule.effectiveFrom)}
                        </TableCell>
                        <TableCell className="text-step--1 text-muted-foreground">
                          {rule.effectiveTo ? day(rule.effectiveTo) : t("open")}
                        </TableCell>
                        <TableCell className="text-step--1 text-muted-foreground">
                          {t(`states.${state}`)}
                        </TableCell>
                        <TableCell className="p-3 text-end">
                          {canEdit &&
                          rule.isActive &&
                          rule.effectiveTo === null ? (
                            <Button
                              aria-label={`${t("edit")}: ${name}`}
                              onClick={() => open(rule)}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              {t("edit")}
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={editing !== null}
        onOpenChange={(isOpen) => {
          if (isPending) return;
          if (!isOpen) setEditing(null);
        }}
      >
        <DialogContent className={dialogFrameClassName("small")}>
          {editing ? (
            <form className="grid" onSubmit={submit}>
              <DialogMasthead
                art="/illustrations/dialogs/payslip.svg"
                eyebrow={t("edit")}
                heading={t(`codes.${editing.code}`)}
              />
              <DialogBody simple>
                <DialogDescription className="m-0 text-sm">
                  {t("dialog.description")}
                </DialogDescription>
                <DialogNotice icon={TriangleAlert}>
                  {t("unverified")}
                </DialogNotice>

                <DialogSection
                  labelFor="rule-effective-from"
                  tag={{ label: all("dialogTagRequired"), required: true }}
                  title={t("dialog.effectiveFrom")}
                >
                  <Input
                    className={fieldClassName}
                    id="rule-effective-from"
                    min={nextDay(editing.effectiveFrom)}
                    onChange={(event) => setEffectiveFrom(event.target.value)}
                    required
                    type="date"
                    value={effectiveFrom}
                  />
                </DialogSection>

                {editing.ruleType === "percentage_ppm" ? (
                  <DialogSection
                    labelFor="rule-rate"
                    tag={{ label: all("dialogTagRequired"), required: true }}
                    title={t("dialog.rate")}
                  >
                    <Input
                      className={fieldClassName}
                      dir="ltr"
                      id="rule-rate"
                      inputMode="decimal"
                      onChange={(event) => setRate(event.target.value)}
                      required
                      value={rate}
                    />
                    <p className="m-0 mt-1 text-step--2 text-muted-foreground">
                      {t("dialog.rateHint")}
                    </p>
                  </DialogSection>
                ) : null}

                {editing.ruleType === "flat_minor" ? (
                  <DialogSection
                    labelFor="rule-flat"
                    tag={{ label: all("dialogTagRequired"), required: true }}
                    title={t("dialog.flat")}
                  >
                    <Input
                      className={fieldClassName}
                      dir="ltr"
                      id="rule-flat"
                      inputMode="decimal"
                      onChange={(event) => setFlat(event.target.value)}
                      required
                      value={flat}
                    />
                  </DialogSection>
                ) : null}

                {editing.ruleType !== "progressive_brackets" ? (
                  <DialogSection
                    labelFor="rule-ceiling"
                    title={t("dialog.ceiling")}
                  >
                    <Input
                      className={fieldClassName}
                      dir="ltr"
                      id="rule-ceiling"
                      inputMode="decimal"
                      onChange={(event) => setCeiling(event.target.value)}
                      value={ceiling}
                    />
                    <p className="m-0 mt-1 text-step--2 text-muted-foreground">
                      {t("dialog.ceilingHint")}
                    </p>
                  </DialogSection>
                ) : (
                  <DialogSection title={t("dialog.brackets")}>
                    <div className="space-y-2" data-testid="bracket-editor">
                      {brackets.map((band, index) => {
                        const last = index === brackets.length - 1;
                        return (
                          <div
                            className="grid grid-cols-[1fr_7rem_auto] items-center gap-2"
                            key={index}
                          >
                            {last ? (
                              <p className="m-0 text-sm text-muted-foreground">
                                {t("dialog.lastBand")}
                              </p>
                            ) : (
                              <Input
                                aria-label={`${t("dialog.upTo")} ${index + 1}`}
                                className={fieldClassName}
                                dir="ltr"
                                inputMode="decimal"
                                onChange={(event) =>
                                  setBrackets((current) =>
                                    current.map((entry, at) =>
                                      at === index
                                        ? { ...entry, upTo: event.target.value }
                                        : entry,
                                    ),
                                  )
                                }
                                required
                                value={band.upTo}
                              />
                            )}
                            <Input
                              aria-label={`${t("dialog.bracketRate")} ${index + 1}`}
                              className={fieldClassName}
                              dir="ltr"
                              inputMode="decimal"
                              onChange={(event) =>
                                setBrackets((current) =>
                                  current.map((entry, at) =>
                                    at === index
                                      ? { ...entry, rate: event.target.value }
                                      : entry,
                                  ),
                                )
                              }
                              required
                              value={band.rate}
                            />
                            {brackets.length > 1 ? (
                              <Button
                                aria-label={t("dialog.removeBand", {
                                  number: index + 1,
                                })}
                                onClick={() =>
                                  setBrackets((current) =>
                                    current.filter((_, at) => at !== index),
                                  )
                                }
                                size="icon"
                                type="button"
                                variant="ghost"
                              >
                                <X className="size-4" />
                              </Button>
                            ) : (
                              <span />
                            )}
                          </div>
                        );
                      })}
                      <Button
                        className="gap-1.5"
                        onClick={() =>
                          setBrackets((current) => [
                            ...current.slice(0, -1),
                            { upTo: "", rate: "" },
                            ...current.slice(-1),
                          ])
                        }
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        <Plus className="size-4" />
                        {t("dialog.addBand")}
                      </Button>
                    </div>
                  </DialogSection>
                )}

                {message ? (
                  <div aria-live="polite">
                    <FormError>{message}</FormError>
                  </div>
                ) : null}
              </DialogBody>
              <DialogActions>
                <CancelButton
                  disabled={isPending}
                  onClick={() => setEditing(null)}
                  type="button"
                >
                  {t("dialog.cancel")}
                </CancelButton>
                <ArrowButton
                  disabled={isPending || effectiveFrom === ""}
                  type="submit"
                >
                  {isPending ? t("dialog.saving") : t("dialog.save")}
                </ArrowButton>
              </DialogActions>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}

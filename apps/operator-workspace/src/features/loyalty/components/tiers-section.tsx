"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatNumber, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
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
import {
  deleteTierAction,
  saveTierAction,
} from "../../../server/loyalty-actions";
import type { Tier } from "../../../server/loyalty";
import { wholeNumberOf } from "../../../lib/whole-number";
import { OutcomeError } from "./outcome-error";

interface TiersSectionProps {
  locale: SupportedLocale;
  mayManage: boolean;
  propertyId: string;
  tiers: readonly Tier[];
}

export function TiersSection({
  locale,
  mayManage,
  propertyId,
  tiers,
}: TiersSectionProps) {
  const t = useTranslations("loyalty.tiers");
  const [editing, setEditing] = useState<Tier | "new" | null>(null);
  const [removing, setRemoving] = useState<Tier | null>(null);

  return (
    <section
      aria-labelledby="loyalty-tiers"
      className="scroll-mt-4 space-y-3"
      id="tiers"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="loyalty-tiers">
            {t("heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("count", { count: tiers.length })}
          </p>
          <p className="mt-0.5 text-step--1 text-muted-foreground">
            {t("organizationWide")}
          </p>
        </div>
        {mayManage ? (
          <Button onClick={() => setEditing("new")} type="button">
            <Plus aria-hidden="true" className="size-4" />
            {t("add")}
          </Button>
        ) : null}
      </div>

      {tiers.length === 0 ? (
        <EmptyState
          description={mayManage ? t("emptyDescription") : t("emptyReadOnly")}
          title={t("emptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.name")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.minPoints")}
                </TableHead>
                <TableHead className="text-end">{t("columns.earn")}</TableHead>
                <TableHead>{t("columns.perk")}</TableHead>
                {mayManage ? (
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {tiers.map((tier) => (
                <TableRow key={tier.id}>
                  <TableCell className="font-medium">
                    {tier.name}
                    <span className="ms-2 text-step--1 font-normal text-muted-foreground">
                      <bdi>{tier.code}</bdi>
                    </span>
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatNumber(tier.minPoints, locale)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatNumber(tier.earnPointsPer100Minor, locale)}
                  </TableCell>
                  <TableCell>{tier.perkSummary ?? "—"}</TableCell>
                  {mayManage ? (
                    <TableCell className="text-end whitespace-nowrap">
                      <Button
                        aria-label={t("editNamed", { name: tier.name })}
                        onClick={() => setEditing(tier)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        {t("edit")}
                      </Button>
                      <Button
                        aria-label={t("removeNamed", { name: tier.name })}
                        onClick={() => setRemoving(tier)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        {t("remove")}
                      </Button>
                    </TableCell>
                  ) : null}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {editing ? (
        <TierDialog
          key={editing === "new" ? "new" : editing.id}
          locale={locale}
          onClose={() => setEditing(null)}
          propertyId={propertyId}
          tier={editing === "new" ? null : editing}
        />
      ) : null}
      {removing ? (
        <RemoveTierDialog
          locale={locale}
          onClose={() => setRemoving(null)}
          propertyId={propertyId}
          tier={removing}
        />
      ) : null}
    </section>
  );
}

function TierDialog({
  locale,
  onClose,
  propertyId,
  tier,
}: {
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  /** The tier being changed, or null to add one. */
  tier: Tier | null;
}) {
  const t = useTranslations("loyalty.tiers");
  const [code, setCode] = useState(tier?.code ?? "");
  const [name, setName] = useState(tier?.name ?? "");
  const [minPoints, setMinPoints] = useState(String(tier?.minPoints ?? 0));
  const [earn, setEarn] = useState(String(tier?.earnPointsPer100Minor ?? 1));
  const [perk, setPerk] = useState(tier?.perkSummary ?? "");
  const [sortOrder, setSortOrder] = useState(String(tier?.sortOrder ?? 0));
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  const minPointsValue = wholeNumberOf(minPoints);
  const earnValue = wholeNumberOf(earn);
  const sortOrderValue = wholeNumberOf(sortOrder);
  const ready =
    code.trim() !== "" &&
    name.trim() !== "" &&
    minPointsValue !== null &&
    minPointsValue >= 0 &&
    earnValue !== null &&
    earnValue >= 0 &&
    sortOrderValue !== null &&
    sortOrderValue >= 0;

  function edited<Value>(set: (value: Value) => void) {
    return (value: Value) => {
      set(value);
      setOutcome({ status: "idle" });
    };
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      !ready ||
      minPointsValue === null ||
      earnValue === null ||
      sortOrderValue === null
    ) {
      return;
    }
    startWorking(async () => {
      const result = await attempt(
        () =>
          saveTierAction(locale, propertyId, {
            code: code.trim(),
            name: name.trim(),
            minPoints: minPointsValue,
            earnPointsPer100Minor: earnValue,
            perkSummary: perk,
            sortOrder: sortOrderValue,
          }),
        "loyalty.save_tier_unreachable",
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
            eyebrow={tier ? t("editTitle") : t("addTitle")}
            heading={tier ? tier.name : t("addHeading")}
            large
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("dialogDescription")}
            </DialogDescription>
            <DialogSection
              hint={tier ? t("codeLockedHint") : t("codeHint")}
              labelFor="tier-code"
              title={t("fields.code")}
            >
              <Input
                aria-describedby="tier-code-hint"
                autoComplete="off"
                className={fieldClassName}
                dir="ltr"
                id="tier-code"
                maxLength={32}
                onChange={(event) => edited(setCode)(event.target.value)}
                readOnly={tier !== null}
                required
                value={code}
              />
            </DialogSection>
            <DialogSection labelFor="tier-name" title={t("fields.name")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="tier-name"
                maxLength={80}
                onChange={(event) => edited(setName)(event.target.value)}
                required
                value={name}
              />
            </DialogSection>
            <DialogSection
              hint={t("minPointsHint")}
              labelFor="tier-min-points"
              title={t("fields.minPoints")}
            >
              <Input
                aria-describedby="tier-min-points-hint"
                className={fieldClassName}
                id="tier-min-points"
                inputMode="numeric"
                onChange={(event) => edited(setMinPoints)(event.target.value)}
                required
                value={minPoints}
              />
            </DialogSection>
            <DialogSection
              hint={t("earnHint")}
              labelFor="tier-earn"
              title={t("fields.earn")}
            >
              <Input
                aria-describedby="tier-earn-hint"
                className={fieldClassName}
                id="tier-earn"
                inputMode="numeric"
                onChange={(event) => edited(setEarn)(event.target.value)}
                required
                value={earn}
              />
            </DialogSection>
            <DialogSection labelFor="tier-perk" title={t("fields.perk")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="tier-perk"
                maxLength={200}
                onChange={(event) => edited(setPerk)(event.target.value)}
                value={perk}
              />
            </DialogSection>
            <DialogSection
              hint={t("sortOrderHint")}
              labelFor="tier-sort"
              title={t("fields.sortOrder")}
            >
              <Input
                aria-describedby="tier-sort-hint"
                className={fieldClassName}
                id="tier-sort"
                inputMode="numeric"
                onChange={(event) => edited(setSortOrder)(event.target.value)}
                value={sortOrder}
              />
            </DialogSection>
            <div aria-live="polite">
              <OutcomeError
                notPermitted={t("notPermitted")}
                outcome={outcome}
              />
            </div>
          </DialogBody>
          <DialogActions hint={ready ? null : t("missing")}>
            <CancelButton disabled={pending} onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready} type="submit">
              {pending ? t("saving") : t("save")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RemoveTierDialog({
  locale,
  onClose,
  propertyId,
  tier,
}: {
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  tier: Tier;
}) {
  const t = useTranslations("loyalty.tiers");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  function remove() {
    startWorking(async () => {
      const result = await attempt(
        () => deleteTierAction(locale, propertyId, tier.id),
        "loyalty.delete_tier_unreachable",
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
      <DialogContent className={dialogFrameClassName("small")}>
        <DialogMasthead eyebrow={t("removeTitle")} heading={tier.name} />
        <DialogBody simple>
          <DialogDescription className="m-0 text-sm">
            {t("removeDescription", { name: tier.name })}
          </DialogDescription>
          <div aria-live="polite">
            <OutcomeError notPermitted={t("notPermitted")} outcome={outcome} />
          </div>
        </DialogBody>
        <DialogActions>
          <CancelButton disabled={pending} onClick={onClose} type="button">
            {t("cancel")}
          </CancelButton>
          <ArrowButton
            disabled={pending}
            onClick={remove}
            tone="danger"
            type="button"
          >
            {pending ? t("removing") : t("removeConfirm")}
          </ArrowButton>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

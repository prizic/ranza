"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatNumber, formatMoney, type SupportedLocale } from "@ranza/i18n";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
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
import { parseAmount, toTypedAmount } from "../../../lib/amount";
import { wholeNumberOf } from "../../../lib/whole-number";
import type { CommandOutcome } from "../../../server/feature-command";
import type { Resource } from "../../../server/resources";
import { saveResourceAction } from "../../../server/resources-actions";
import {
  RESOURCE_KINDS,
  RESOURCE_STATUSES,
  isResourceKind,
  isResourceStatus,
  type ResourceKind,
  type ResourceStatus,
} from "../types";
import { OutcomeError } from "./outcome-error";

interface ResourcesSectionProps {
  currencyHint: string;
  locale: SupportedLocale;
  mayManage: boolean;
  propertyId: string;
  resources: readonly Resource[];
}

export function ResourcesSection({
  currencyHint,
  locale,
  mayManage,
  propertyId,
  resources,
}: ResourcesSectionProps) {
  const t = useTranslations("resources.list");
  const [editing, setEditing] = useState<Resource | "new" | null>(null);

  return (
    <section
      aria-labelledby="resources-list"
      className="scroll-mt-4 space-y-3"
      id="resources"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="resources-list">
            {t("heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("count", { count: resources.length })}
          </p>
        </div>
        {mayManage ? (
          <Button onClick={() => setEditing("new")} type="button">
            <Plus aria-hidden="true" className="size-4" />
            {t("add")}
          </Button>
        ) : null}
      </div>

      {resources.length === 0 ? (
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
                <TableHead>{t("columns.kind")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.capacity")}
                </TableHead>
                <TableHead className="text-end">{t("columns.rate")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                {mayManage ? (
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {resources.map((resource) => (
                <TableRow key={resource.id}>
                  <TableCell className="font-medium">
                    {resource.name}
                    <span className="ms-2 text-step--1 font-normal text-muted-foreground">
                      <bdi>{resource.code}</bdi>
                    </span>
                  </TableCell>
                  <TableCell>{t(`kinds.${resource.resourceKind}`)}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatNumber(resource.capacity, locale)}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {resource.hourlyRateMinor === 0
                      ? t("noCharge")
                      : t("perHour", {
                          amount: formatMoney(
                            resource.hourlyRateMinor,
                            resource.currency,
                            locale,
                          ),
                        })}
                  </TableCell>
                  <TableCell>{t(`statuses.${resource.status}`)}</TableCell>
                  {mayManage ? (
                    <TableCell className="text-end">
                      <Button
                        aria-label={t("editNamed", { name: resource.name })}
                        onClick={() => setEditing(resource)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        {t("edit")}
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
        <ResourceDialog
          currencyHint={currencyHint}
          key={editing === "new" ? "new" : editing.id}
          locale={locale}
          onClose={() => setEditing(null)}
          propertyId={propertyId}
          resource={editing === "new" ? null : editing}
        />
      ) : null}
    </section>
  );
}

function ResourceDialog({
  currencyHint,
  locale,
  onClose,
  propertyId,
  resource,
}: {
  currencyHint: string;
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  /** The resource being changed, or null to add one. */
  resource: Resource | null;
}) {
  const t = useTranslations("resources.list");
  const [code, setCode] = useState(resource?.code ?? "");
  const [name, setName] = useState(resource?.name ?? "");
  const [kind, setKind] = useState<ResourceKind>(
    resource?.resourceKind ?? "meeting_room",
  );
  const [capacity, setCapacity] = useState(String(resource?.capacity ?? 1));
  const [rate, setRate] = useState(
    resource ? toTypedAmount(resource.hourlyRateMinor, resource.currency) : "0",
  );
  const [currency, setCurrency] = useState(resource?.currency ?? currencyHint);
  const [status, setStatus] = useState<ResourceStatus>(
    resource?.status ?? "active",
  );
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  const parsedRate = parseAmount(rate, currency.toUpperCase(), locale);
  const capacityValue = wholeNumberOf(capacity);
  const rateFault = parsedRate.ok ? null : parsedRate.fault;
  const ready =
    code.trim() !== "" &&
    name.trim() !== "" &&
    capacityValue !== null &&
    capacityValue >= 1 &&
    parsedRate.ok &&
    /^[A-Za-z]{3}$/.test(currency);

  const edited =
    <Value,>(set: (value: Value) => void) =>
    (value: Value) => {
      set(value);
      setOutcome({ status: "idle" });
    };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !parsedRate.ok || capacityValue === null) return;
    startWorking(async () => {
      const result = await attempt(
        () =>
          saveResourceAction(locale, propertyId, {
            code: code.trim(),
            name: name.trim(),
            resourceKind: kind,
            capacity: capacityValue,
            hourlyRateMinor: parsedRate.minor,
            currency: currency.toUpperCase(),
            status,
          }),
        "resources.save_resource_unreachable",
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
            eyebrow={resource ? t("editTitle") : t("addTitle")}
            heading={resource ? resource.name : t("addHeading")}
            large
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("dialogDescription")}
            </DialogDescription>
            <DialogSection
              hint={resource ? t("codeLockedHint") : t("codeHint")}
              labelFor="resource-code"
              title={t("fields.code")}
            >
              <Input
                aria-describedby="resource-code-hint"
                autoComplete="off"
                className={fieldClassName}
                dir="ltr"
                id="resource-code"
                maxLength={40}
                onChange={(event) => edited(setCode)(event.target.value)}
                readOnly={resource !== null}
                required
                value={code}
              />
            </DialogSection>
            <DialogSection labelFor="resource-name" title={t("fields.name")}>
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="resource-name"
                maxLength={80}
                onChange={(event) => edited(setName)(event.target.value)}
                required
                value={name}
              />
            </DialogSection>
            <DialogSection labelFor="resource-kind" title={t("fields.kind")}>
              <Select
                onValueChange={(value) => {
                  if (isResourceKind(value)) edited(setKind)(value);
                }}
                value={kind}
              >
                <SelectTrigger className={fieldClassName} id="resource-kind">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESOURCE_KINDS.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`kinds.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogSection>
            <DialogSection
              hint={t("capacityHint")}
              labelFor="resource-capacity"
              title={t("fields.capacity")}
            >
              <Input
                aria-describedby="resource-capacity-hint"
                className={fieldClassName}
                id="resource-capacity"
                inputMode="numeric"
                onChange={(event) => edited(setCapacity)(event.target.value)}
                required
                value={capacity}
              />
            </DialogSection>
            <DialogSection
              hint={t("rateHint")}
              labelFor="resource-rate"
              title={t("fields.rate")}
            >
              <div className="grid grid-cols-[1fr_6rem] gap-3">
                <Input
                  aria-describedby="resource-rate-hint"
                  aria-invalid={rateFault !== null}
                  autoComplete="off"
                  className={fieldClassName}
                  dir="ltr"
                  id="resource-rate"
                  inputMode="decimal"
                  onChange={(event) => edited(setRate)(event.target.value)}
                  required
                  value={rate}
                />
                <Input
                  aria-label={t("fields.currency")}
                  autoComplete="off"
                  className={`${fieldClassName} uppercase`}
                  dir="ltr"
                  maxLength={3}
                  onChange={(event) => edited(setCurrency)(event.target.value)}
                  required
                  value={currency}
                />
              </div>
              {rateFault ? (
                <p className="m-0 text-step--1 text-destructive" role="alert">
                  {t(`rateFault.${rateFault}`)}
                </p>
              ) : null}
            </DialogSection>
            <DialogSection
              hint={t("statusHint")}
              titleId="resource-status-title"
              title={t("fields.status")}
            >
              <ChoiceGroup
                labelledBy="resource-status-title"
                name="status"
                onChange={(value) => {
                  if (isResourceStatus(value)) edited(setStatus)(value);
                }}
                options={RESOURCE_STATUSES.map((value) => ({
                  label: t(`statuses.${value}`),
                  value,
                }))}
                value={status}
              />
            </DialogSection>
            <div aria-live="polite">
              <OutcomeError outcome={outcome} />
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

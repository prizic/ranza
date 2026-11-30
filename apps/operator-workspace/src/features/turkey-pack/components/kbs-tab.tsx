"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Field,
  FormError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  StatusBadge,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  type StatusTone,
} from "@ranza/ui";
import { CircleAlert, CircleCheck, Clock, Send } from "lucide-react";
import type { KbsDispatchRow, KbsQueueRow } from "@ranza/turkey-pack";
import {
  kbsFileAction,
  prepareKbsReportAction,
  recordKbsOutcomeAction,
  retryKbsDispatchAction,
  saveKbsSettingsAction,
} from "../../../server/turkey-pack";
import type { ComplianceViewData } from "../../../server/turkey-pack-data";
import { downloadText, useComplianceCommand } from "../use-compliance-command";

type KbsData = NonNullable<ComplianceViewData["kbs"]>;

const FACILITY_TYPES = ["hotel", "dormitory", "hostel", "apart"] as const;
const ENDPOINT_MODES = ["xml_export", "sandbox_http", "live_http"] as const;

const STATUS_TONE: Record<KbsDispatchRow["status"], StatusTone> = {
  pending: "warning",
  submitted: "info",
  acknowledged: "success",
  failed: "danger",
};
const STATUS_ICON = {
  pending: Clock,
  submitted: Send,
  acknowledged: CircleCheck,
  failed: CircleAlert,
} as const;

export function KbsTab({
  data,
  kbs,
  locale,
  propertyId,
}: {
  data: ComplianceViewData;
  kbs: KbsData;
  locale: SupportedLocale;
  propertyId: string;
}) {
  return (
    <div className="space-y-6">
      <SettingsCard
        canEdit={data.can.kbs}
        kbs={kbs}
        locale={locale}
        propertyId={propertyId}
      />
      {data.can.kbs ? (
        <>
          <QueueCard
            kbs={kbs}
            locale={locale}
            propertyId={propertyId}
            rows={kbs.queue}
          />
          <LedgerCard
            locale={locale}
            propertyId={propertyId}
            rows={kbs.dispatches}
            timeZone={data.timeZone}
          />
        </>
      ) : null}
    </div>
  );
}

function SettingsCard({
  canEdit,
  kbs,
  locale,
  propertyId,
}: {
  canEdit: boolean;
  kbs: KbsData;
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("compliance.kbs");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const current = kbs.settings;
  const [facilityCode, setFacilityCode] = useState(current?.facilityCode ?? "");
  const [facilityType, setFacilityType] = useState<string>(
    current?.facilityType ?? "hotel",
  );
  const [endpointMode, setEndpointMode] = useState<string>(
    current?.endpointMode ?? "xml_export",
  );
  const [enabled, setEnabled] = useState(current?.enabled ?? false);
  const [saved, setSaved] = useState(false);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("settingsTitle")}</CardTitle>
        <CardDescription>{t("intro")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSaved(false);
            command.run(
              () =>
                saveKbsSettingsAction(locale, propertyId, {
                  facilityCode,
                  facilityType,
                  endpointMode,
                  enabled,
                }),
              () => setSaved(true),
            );
          }}
        >
          <Field htmlFor="kbs-facility-code" label={t("facilityCode")}>
            <Input
              disabled={!canEdit}
              id="kbs-facility-code"
              maxLength={40}
              onChange={(event) => setFacilityCode(event.target.value)}
              required
              value={facilityCode}
            />
          </Field>
          <Field htmlFor="kbs-facility-type" label={t("facilityType")}>
            <Select
              disabled={!canEdit}
              onValueChange={setFacilityType}
              value={facilityType}
            >
              <SelectTrigger id="kbs-facility-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {FACILITY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {t(`types.${type}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field
            hint={t(
              `modeHints.${endpointMode as (typeof ENDPOINT_MODES)[number]}`,
            )}
            htmlFor="kbs-endpoint-mode"
            label={t("endpointMode")}
          >
            <Select
              disabled={!canEdit}
              onValueChange={setEndpointMode}
              value={endpointMode}
            >
              <SelectTrigger
                aria-describedby="kbs-endpoint-mode-hint"
                id="kbs-endpoint-mode"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ENDPOINT_MODES.map((mode) => (
                  <SelectItem key={mode} value={mode}>
                    {t(`modes.${mode}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <div className="flex items-center gap-3 self-end pb-2">
            <Checkbox
              checked={enabled}
              disabled={!canEdit}
              id="kbs-enabled"
              onCheckedChange={(next) => setEnabled(next === true)}
            />
            <label className="text-step-0" htmlFor="kbs-enabled">
              {t("enabled")}
            </label>
          </div>
          {canEdit ? (
            <div className="flex items-center gap-4 sm:col-span-2">
              <Button disabled={command.isPending} type="submit">
                {command.isPending ? c("saving") : c("save")}
              </Button>
              {saved ? (
                <p className="text-step--1 text-muted-foreground" role="status">
                  {t("saved")}
                </p>
              ) : null}
            </div>
          ) : (
            <p className="text-step--1 text-muted-foreground sm:col-span-2">
              {t("readOnly")}
            </p>
          )}
          {command.failure ? (
            <FormError className="sm:col-span-2">{command.failure}</FormError>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}

function QueueCard({
  kbs,
  locale,
  propertyId,
  rows,
}: {
  kbs: KbsData;
  locale: SupportedLocale;
  propertyId: string;
  rows: readonly KbsQueueRow[];
}) {
  const t = useTranslations("compliance.kbs");
  const command = useComplianceCommand();
  const [working, setWorking] = useState<string | null>(null);

  if (!kbs.settings?.enabled) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t("queueTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground">{t("queueOff")}</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("queueTitle")}</CardTitle>
        <CardDescription>{t("queueIntro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {command.failure ? <FormError>{command.failure}</FormError> : null}
        {rows.length === 0 ? (
          <EmptyState description={t("queueIntro")} title={t("queueEmpty")} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.guest")}</TableHead>
                <TableHead>{t("columns.unit")}</TableHead>
                <TableHead>{t("columns.event")}</TableHead>
                <TableHead>{t("columns.document")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.action")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const key = `${row.stayId}:${row.eventKind}`;
                return (
                  <TableRow data-testid="kbs-queue-row" key={key}>
                    <TableCell className="font-medium">
                      {row.guestName}
                    </TableCell>
                    <TableCell>{row.unitName}</TableCell>
                    <TableCell>
                      {t(`events.${row.eventKind}`)}
                      <span className="block text-step--1 text-muted-foreground">
                        {formatDate(
                          new Date(`${row.startsOn}T00:00:00Z`),
                          locale,
                          {
                            timeZone: "UTC",
                          },
                        )}
                        {" – "}
                        {formatDate(
                          new Date(`${row.endsOn}T00:00:00Z`),
                          locale,
                          {
                            timeZone: "UTC",
                          },
                        )}
                      </span>
                    </TableCell>
                    <TableCell>
                      {row.documentType && row.documentMasked ? (
                        <>
                          {t(`docTypes.${row.documentType}`)}
                          <span className="block font-mono text-step--1 text-muted-foreground">
                            {row.documentMasked}
                          </span>
                        </>
                      ) : (
                        <span className="text-muted-foreground">
                          {t("noDocument")}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-end">
                      {row.identityValid ? (
                        <Button
                          disabled={command.isPending && working === key}
                          onClick={() => {
                            setWorking(key);
                            command.run(
                              () =>
                                prepareKbsReportAction(
                                  locale,
                                  propertyId,
                                  row.stayId,
                                  row.eventKind,
                                ),
                              (file) => {
                                if (file) downloadText(file.fileName, file.xml);
                              },
                            );
                          }}
                          size="sm"
                          type="button"
                        >
                          {t("prepare")}
                        </Button>
                      ) : (
                        <span className="text-step--1 text-muted-foreground">
                          {t("unreportable")}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function LedgerCard({
  locale,
  propertyId,
  rows,
  timeZone,
}: {
  locale: SupportedLocale;
  propertyId: string;
  rows: readonly KbsDispatchRow[];
  timeZone: string;
}) {
  const t = useTranslations("compliance.kbs");
  const command = useComplianceCommand();
  const [reporting, setReporting] = useState<KbsDispatchRow | null>(null);
  const [failing, setFailing] = useState<KbsDispatchRow | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("ledgerTitle")}</CardTitle>
        <CardDescription>{t("ledgerIntro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {command.failure ? <FormError>{command.failure}</FormError> : null}
        {rows.length === 0 ? (
          <EmptyState description={t("ledgerIntro")} title={t("ledgerEmpty")} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("ledgerColumns.when")}</TableHead>
                <TableHead>{t("ledgerColumns.event")}</TableHead>
                <TableHead>{t("ledgerColumns.document")}</TableHead>
                <TableHead>{t("ledgerColumns.status")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.action")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const Icon = STATUS_ICON[row.status];
                return (
                  <TableRow data-testid="kbs-ledger-row" key={row.id}>
                    <TableCell>
                      {formatDate(new Date(row.createdAt), locale, {
                        timeZone,
                      })}
                    </TableCell>
                    <TableCell>{t(`events.${row.eventKind}`)}</TableCell>
                    <TableCell className="font-mono text-step--1">
                      {row.documentMasked}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        icon={Icon}
                        label={t(`statuses.${row.status}`)}
                        tone={STATUS_TONE[row.status]}
                      />
                      {row.externalReference ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {row.externalReference}
                        </span>
                      ) : null}
                      {row.errorMessage ? (
                        <span className="block text-step--1 text-destructive">
                          {row.errorMessage}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="space-x-2 text-end rtl:space-x-reverse">
                      <Button
                        disabled={command.isPending}
                        onClick={() =>
                          command.run(
                            () => kbsFileAction(locale, propertyId, row.id),
                            (file) => {
                              if (file) downloadText(file.fileName, file.xml);
                            },
                          )
                        }
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {t("download")}
                      </Button>
                      {row.status === "pending" ||
                      row.status === "submitted" ? (
                        <>
                          <Button
                            onClick={() => setReporting(row)}
                            size="sm"
                            type="button"
                          >
                            {t("markReported")}
                          </Button>
                          <Button
                            onClick={() => setFailing(row)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            {t("markFailed")}
                          </Button>
                        </>
                      ) : null}
                      {row.status === "failed" ? (
                        <Button
                          disabled={command.isPending}
                          onClick={() =>
                            command.run(() =>
                              retryKbsDispatchAction(
                                locale,
                                propertyId,
                                row.id,
                              ),
                            )
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("retry")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
      <OutcomeDialog
        kind="reported"
        locale={locale}
        onClose={() => setReporting(null)}
        propertyId={propertyId}
        row={reporting}
      />
      <OutcomeDialog
        kind="failed"
        locale={locale}
        onClose={() => setFailing(null)}
        propertyId={propertyId}
        row={failing}
      />
    </Card>
  );
}

function OutcomeDialog({
  kind,
  locale,
  onClose,
  propertyId,
  row,
}: {
  kind: "reported" | "failed";
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  row: KbsDispatchRow | null;
}) {
  const t = useTranslations("compliance.kbs");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const [text, setText] = useState("");

  function close(): void {
    setText("");
    command.clear();
    onClose();
  }

  return (
    <Dialog
      onOpenChange={(open) => (open ? undefined : close())}
      open={row !== null}
    >
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!row) return;
            command.run(
              () =>
                recordKbsOutcomeAction(
                  locale,
                  propertyId,
                  row.id,
                  kind === "reported"
                    ? { status: "acknowledged", reference: text.trim() }
                    : { status: "failed", message: text.trim() },
                ),
              close,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>{t(`${kind}Dialog.title`)}</DialogTitle>
            <DialogDescription>
              {t(`${kind}Dialog.description`)}
            </DialogDescription>
          </DialogHeader>
          <div className="my-4">
            <Field
              htmlFor={`kbs-${kind}-text`}
              label={t(`${kind}Dialog.label`)}
            >
              <Input
                autoFocus
                id={`kbs-${kind}-text`}
                maxLength={300}
                onChange={(event) => setText(event.target.value)}
                required
                value={text}
              />
            </Field>
            {command.failure ? (
              <FormError className="mt-2">{command.failure}</FormError>
            ) : null}
          </div>
          <DialogFooter>
            <Button onClick={close} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button
              disabled={command.isPending || text.trim() === ""}
              type="submit"
            >
              {t(`${kind}Dialog.submit`)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

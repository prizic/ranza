"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { formatDate, formatMoney, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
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
import { Ban, CircleCheck, FileText, Send } from "lucide-react";
import type { GibDocumentRow, InvoicePreview } from "@ranza/turkey-pack";
import {
  cancelGibDocumentAction,
  configureGibSeriesAction,
  gibDocumentFileAction,
  issueGibDocumentAction,
  recordGibSubmissionAction,
} from "../../../server/turkey-pack";
import type { ComplianceViewData } from "../../../server/turkey-pack-data";
import { downloadText, useComplianceCommand } from "../use-compliance-command";

type GibData = NonNullable<ComplianceViewData["gib"]>;

const STATUS_TONE: Record<GibDocumentRow["status"], StatusTone> = {
  issued: "info",
  submitted: "warning",
  accepted: "success",
  cancelled: "neutral",
};
const STATUS_ICON = {
  issued: FileText,
  submitted: Send,
  accepted: CircleCheck,
  cancelled: Ban,
} as const;

export function GibTab({
  data,
  gib,
  locale,
  propertyId,
}: {
  data: ComplianceViewData;
  gib: GibData;
  locale: SupportedLocale;
  propertyId: string;
}) {
  return (
    <div className="space-y-6">
      {gib.folio ? (
        <InvoicePanel
          folio={gib.folio}
          locale={locale}
          propertyId={propertyId}
        />
      ) : gib.folioUnavailable ? (
        <UnavailableFolio />
      ) : null}
      <SeriesCard
        canEdit={data.can.gib}
        gib={gib}
        locale={locale}
        propertyId={propertyId}
        today={data.today}
      />
      {data.can.gib ? (
        <DocumentsCard
          documents={gib.documents}
          locale={locale}
          propertyId={propertyId}
          timeZone={data.timeZone}
        />
      ) : null}
    </div>
  );
}

function UnavailableFolio() {
  const t = useTranslations("compliance.gib.invoice");
  return (
    <Card>
      <CardContent className="pt-6">
        <p role="status">{t("unavailable")}</p>
      </CardContent>
    </Card>
  );
}

function SeriesCard({
  canEdit,
  gib,
  locale,
  propertyId,
  today,
}: {
  canEdit: boolean;
  gib: GibData;
  locale: SupportedLocale;
  propertyId: string;
  today: string;
}) {
  const t = useTranslations("compliance.gib");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(today.slice(0, 4));
  const [kind, setKind] = useState("e_arsiv");
  const [prefix, setPrefix] = useState("");
  const [vkn, setVkn] = useState("");
  const [title, setTitle] = useState("");
  const [office, setOffice] = useState("");

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("seriesTitle")}</CardTitle>
        <CardDescription>{t("intro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {gib.series.length === 0 ? (
          <EmptyState description={t("seriesHint")} title={t("seriesEmpty")} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("seriesColumns.series")}</TableHead>
                <TableHead>{t("seriesColumns.kind")}</TableHead>
                <TableHead>{t("seriesColumns.issuer")}</TableHead>
                <TableHead>{t("seriesColumns.next")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {gib.series.map((series) => (
                <TableRow data-testid="gib-series-row" key={series.id}>
                  <TableCell className="font-mono">
                    {series.seriesPrefix}
                    {series.fiscalYear}
                  </TableCell>
                  <TableCell>{t(`kinds.${series.documentKind}`)}</TableCell>
                  <TableCell>
                    {series.issuerTitle}
                    <span className="block font-mono text-step--1 text-muted-foreground">
                      {series.issuerVkn}
                    </span>
                  </TableCell>
                  <TableCell className="font-mono">
                    {series.seriesPrefix}
                    {series.fiscalYear}
                    {String(series.lastSequence + 1).padStart(9, "0")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        {canEdit ? (
          <>
            <Button
              onClick={() => setOpen(true)}
              type="button"
              variant="outline"
            >
              {t("addSeries")}
            </Button>
            <Dialog onOpenChange={setOpen} open={open}>
              <DialogContent>
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    command.run(
                      () =>
                        configureGibSeriesAction(locale, propertyId, {
                          fiscalYear: Number(year),
                          documentKind: kind,
                          seriesPrefix: prefix,
                          issuerVkn: vkn,
                          issuerTitle: title,
                          issuerTaxOffice: office,
                        }),
                      () => setOpen(false),
                    );
                  }}
                >
                  <DialogHeader>
                    <DialogTitle>{t("addSeries")}</DialogTitle>
                    <DialogDescription>{t("seriesHint")}</DialogDescription>
                  </DialogHeader>
                  <div className="my-4 grid gap-4 sm:grid-cols-2">
                    <Field htmlFor="gib-year" label={t("fiscalYear")}>
                      <Input
                        id="gib-year"
                        inputMode="numeric"
                        onChange={(event) => setYear(event.target.value)}
                        required
                        value={year}
                      />
                    </Field>
                    <Field htmlFor="gib-kind" label={t("seriesColumns.kind")}>
                      <Select onValueChange={setKind} value={kind}>
                        <SelectTrigger id="gib-kind">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="e_arsiv">
                            {t("kinds.e_arsiv")}
                          </SelectItem>
                          <SelectItem value="e_fatura">
                            {t("kinds.e_fatura")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </Field>
                    <Field
                      hint={t("prefixHint")}
                      htmlFor="gib-prefix"
                      label={t("prefix")}
                    >
                      <Input
                        aria-describedby="gib-prefix-hint"
                        id="gib-prefix"
                        maxLength={3}
                        onChange={(event) =>
                          setPrefix(event.target.value.toUpperCase())
                        }
                        required
                        value={prefix}
                      />
                    </Field>
                    <Field htmlFor="gib-vkn" label={t("issuerVkn")}>
                      <Input
                        id="gib-vkn"
                        inputMode="numeric"
                        maxLength={10}
                        onChange={(event) => setVkn(event.target.value)}
                        required
                        value={vkn}
                      />
                    </Field>
                    <Field htmlFor="gib-title" label={t("issuerTitle")}>
                      <Input
                        id="gib-title"
                        onChange={(event) => setTitle(event.target.value)}
                        required
                        value={title}
                      />
                    </Field>
                    <Field htmlFor="gib-office" label={t("issuerTaxOffice")}>
                      <Input
                        id="gib-office"
                        onChange={(event) => setOffice(event.target.value)}
                        required
                        value={office}
                      />
                    </Field>
                  </div>
                  {command.failure ? (
                    <FormError>{command.failure}</FormError>
                  ) : null}
                  <DialogFooter className="mt-4">
                    <Button
                      onClick={() => setOpen(false)}
                      type="button"
                      variant="outline"
                    >
                      {c("cancel")}
                    </Button>
                    <Button disabled={command.isPending} type="submit">
                      {command.isPending ? c("saving") : c("save")}
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InvoicePanel({
  folio,
  locale,
  propertyId,
}: {
  folio: InvoicePreview;
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("compliance.gib.invoice");
  const g = useTranslations("compliance.gib");
  const command = useComplianceCommand();
  // One key per opening of the form: a retry of the same form is the same
  // request, and a second document is a second form.
  const key = useRef(`gib-${crypto.randomUUID()}`);
  const money = (minor: number) => formatMoney(minor, folio.currency, locale);
  const [seriesId, setSeriesId] = useState(folio.series[0]?.id ?? "");
  const [buyerName, setBuyerName] = useState(
    folio.billingPartyName ?? folio.guestName ?? "",
  );
  const [buyerTaxId, setBuyerTaxId] = useState(folio.billingTaxId ?? "");
  const [buyerOffice, setBuyerOffice] = useState("");
  const chosen = folio.series.find((one) => one.id === seriesId);
  const blocked =
    folio.liveDocumentId !== null ||
    folio.currency !== "TRY" ||
    folio.series.length === 0 ||
    folio.subtotalMinor <= 0;

  return (
    <Card data-testid="gib-invoice-panel">
      <CardHeader>
        <CardTitle>
          {t("title", { guest: folio.guestName ?? folio.propertyName })}
        </CardTitle>
        <CardDescription>{t("intro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("lineDescription")}</TableHead>
              <TableHead>{t("lineKind")}</TableHead>
              <TableHead className="text-end">{t("lineAmount")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {folio.lines.map((line, index) => (
              <TableRow key={`${line.description}-${index}`}>
                <TableCell>
                  {line.description}
                  {line.taxCode ? (
                    <span className="block text-step--1 text-muted-foreground">
                      {line.taxCode}
                    </span>
                  ) : null}
                </TableCell>
                <TableCell>{t(`lineKinds.${line.kind}`)}</TableCell>
                <TableCell className="text-end font-mono">
                  {money(line.amountMinor)}
                </TableCell>
              </TableRow>
            ))}
            <TableRow>
              <TableCell className="font-medium" colSpan={2}>
                {t("subtotal")}
              </TableCell>
              <TableCell
                className="text-end font-mono"
                data-testid="gib-subtotal"
              >
                {money(folio.subtotalMinor)}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium" colSpan={2}>
                {t("tax")}
              </TableCell>
              <TableCell className="text-end font-mono" data-testid="gib-tax">
                {money(folio.taxMinor)}
              </TableCell>
            </TableRow>
            <TableRow>
              <TableCell className="font-medium" colSpan={2}>
                {t("total")}
              </TableCell>
              <TableCell
                className="text-end font-mono font-medium"
                data-testid="gib-total"
              >
                {money(folio.subtotalMinor + folio.taxMinor)}
              </TableCell>
            </TableRow>
          </TableBody>
        </Table>
        <p className="text-step--1 text-muted-foreground">{t("mirrorNote")}</p>

        {folio.liveDocumentId ? (
          <p role="status">{t("liveDocument")}</p>
        ) : folio.currency !== "TRY" ? (
          <p role="status">{t("notLira", { currency: folio.currency })}</p>
        ) : folio.series.length === 0 ? (
          <p role="status">
            {t("noSeries", { year: folio.issueDate.slice(0, 4) })}
          </p>
        ) : folio.subtotalMinor <= 0 ? (
          <p role="status">{t("nothingBilled")}</p>
        ) : null}

        <form
          className="grid gap-4 sm:grid-cols-2"
          onSubmit={(event) => {
            event.preventDefault();
            command.run<{ documentId: string }>(
              () =>
                issueGibDocumentAction(locale, propertyId, {
                  folioId: folio.folioId,
                  seriesId,
                  buyerName,
                  buyerTaxId,
                  buyerTaxOffice: buyerOffice,
                  idempotencyKey: key.current,
                }),
              () => {
                const url = new URL(window.location.href);
                url.searchParams.delete("folio");
                window.location.assign(url);
              },
            );
          }}
        >
          <Field htmlFor="gib-buyer-name" label={t("buyerName")}>
            <Input
              disabled={blocked}
              id="gib-buyer-name"
              onChange={(event) => setBuyerName(event.target.value)}
              required
              value={buyerName}
            />
          </Field>
          <Field
            hint={t("buyerTaxIdHint")}
            htmlFor="gib-buyer-tax-id"
            label={t("buyerTaxId")}
          >
            <Input
              aria-describedby="gib-buyer-tax-id-hint"
              disabled={blocked}
              id="gib-buyer-tax-id"
              inputMode="numeric"
              maxLength={11}
              onChange={(event) => setBuyerTaxId(event.target.value)}
              value={buyerTaxId}
            />
          </Field>
          <Field htmlFor="gib-buyer-office" label={t("buyerTaxOffice")}>
            <Input
              disabled={blocked}
              id="gib-buyer-office"
              onChange={(event) => setBuyerOffice(event.target.value)}
              value={buyerOffice}
            />
          </Field>
          <Field htmlFor="gib-series" label={t("series")}>
            <Select
              disabled={blocked}
              onValueChange={setSeriesId}
              value={seriesId}
            >
              <SelectTrigger id="gib-series">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {folio.series.map((one) => (
                  <SelectItem key={one.id} value={one.id}>
                    {one.seriesPrefix}
                    {one.fiscalYear} · {g(`kinds.${one.documentKind}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {chosen ? (
            <p className="text-step--1 text-muted-foreground sm:col-span-2">
              {t("willBe", {
                number: `${chosen.seriesPrefix}${chosen.fiscalYear}${String(chosen.lastSequence + 1).padStart(9, "0")}`,
              })}
            </p>
          ) : null}
          {command.failure ? (
            <FormError className="sm:col-span-2">{command.failure}</FormError>
          ) : null}
          <div className="sm:col-span-2">
            <Button
              data-testid="gib-issue"
              disabled={blocked || command.isPending || buyerName.trim() === ""}
              type="submit"
            >
              {command.isPending ? t("issuing") : t("issue")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

type Dialogue = { kind: "sent" | "accepted" | "cancel"; row: GibDocumentRow };

function DocumentsCard({
  documents,
  locale,
  propertyId,
  timeZone,
}: {
  documents: readonly GibDocumentRow[];
  locale: SupportedLocale;
  propertyId: string;
  timeZone: string;
}) {
  const t = useTranslations("compliance.gib");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [text, setText] = useState("");

  function close(): void {
    setDialogue(null);
    setText("");
    command.clear();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("documentsTitle")}</CardTitle>
        <CardDescription>{t("documentsIntro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {command.failure && dialogue === null ? (
          <FormError>{command.failure}</FormError>
        ) : null}
        {documents.length === 0 ? (
          <EmptyState
            description={t("documentsIntro")}
            title={t("documentsEmpty")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.number")}</TableHead>
                <TableHead>{t("columns.buyer")}</TableHead>
                <TableHead className="text-end">{t("columns.total")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.map((row) => {
                const Icon = STATUS_ICON[row.status];
                return (
                  <TableRow data-testid="gib-document-row" key={row.id}>
                    <TableCell className="font-mono">
                      {row.documentNumber}
                      <span className="block font-sans text-step--1 text-muted-foreground">
                        {t(`kinds.${row.documentKind}`)} ·{" "}
                        {formatDate(new Date(row.issuedAt), locale, {
                          timeZone,
                        })}
                      </span>
                    </TableCell>
                    <TableCell>
                      {row.buyerName}
                      {row.buyerTaxId ? (
                        <span className="block font-mono text-step--1 text-muted-foreground">
                          {row.buyerTaxId}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end font-mono">
                      {formatMoney(row.totalMinor, row.currency, locale)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        icon={Icon}
                        label={t(`statuses.${row.status}`)}
                        tone={STATUS_TONE[row.status]}
                      />
                      {row.cancelReason ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {row.cancelReason}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="space-x-2 text-end rtl:space-x-reverse">
                      <Button
                        disabled={command.isPending}
                        onClick={() =>
                          command.run(
                            () =>
                              gibDocumentFileAction(locale, propertyId, row.id),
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
                      {row.status === "issued" ? (
                        <Button
                          onClick={() => setDialogue({ kind: "sent", row })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("recordSent")}
                        </Button>
                      ) : null}
                      {row.status === "submitted" ? (
                        <Button
                          onClick={() => setDialogue({ kind: "accepted", row })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("recordAccepted")}
                        </Button>
                      ) : null}
                      {row.status !== "cancelled" ? (
                        <Button
                          onClick={() => setDialogue({ kind: "cancel", row })}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("cancel")}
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
      <Dialog
        onOpenChange={(open) => (open ? undefined : close())}
        open={dialogue !== null}
      >
        <DialogContent>
          {dialogue ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                command.run(
                  () =>
                    dialogue.kind === "cancel"
                      ? cancelGibDocumentAction(
                          locale,
                          propertyId,
                          dialogue.row.id,
                          text,
                        )
                      : recordGibSubmissionAction(
                          locale,
                          propertyId,
                          dialogue.row.id,
                          dialogue.kind === "sent" ? "submitted" : "accepted",
                          text,
                        ),
                  close,
                );
              }}
            >
              <DialogHeader>
                <DialogTitle>
                  {t(`dialogs.${dialogue.kind}.title`, {
                    number: dialogue.row.documentNumber,
                  })}
                </DialogTitle>
                <DialogDescription>
                  {t(`dialogs.${dialogue.kind}.description`)}
                </DialogDescription>
              </DialogHeader>
              <div className="my-4">
                <Field
                  htmlFor="gib-dialog-text"
                  label={t(`dialogs.${dialogue.kind}.label`)}
                >
                  <Input
                    autoFocus
                    id="gib-dialog-text"
                    maxLength={500}
                    onChange={(event) => setText(event.target.value)}
                    required={dialogue.kind === "cancel"}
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
                  disabled={
                    command.isPending ||
                    (dialogue.kind === "cancel" && text.trim().length < 3)
                  }
                  type="submit"
                >
                  {t(`dialogs.${dialogue.kind}.submit`)}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

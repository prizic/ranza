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
  Textarea,
  type StatusTone,
} from "@ranza/ui";
import { CircleAlert, CircleCheck, Clock, ShieldAlert } from "lucide-react";
import type { KvkkRequestRow, RetentionRow } from "@ranza/turkey-pack";
import { RECORD_CATEGORIES, REQUEST_TYPES } from "../choices";
import {
  openKvkkRequestAction,
  resolveKvkkRequestAction,
  searchKvkkGuestsAction,
  setKvkkRetentionAction,
} from "../../../server/turkey-pack";
import type { ComplianceViewData } from "../../../server/turkey-pack-data";
import { useComplianceCommand } from "../use-compliance-command";

type KvkkData = NonNullable<ComplianceViewData["kvkk"]>;

const STATUS_TONE: Record<KvkkRequestRow["status"], StatusTone> = {
  open: "warning",
  in_review: "info",
  fulfilled: "success",
  rejected_legal_hold: "neutral",
};
const STATUS_ICON = {
  open: Clock,
  in_review: Clock,
  fulfilled: CircleCheck,
  rejected_legal_hold: ShieldAlert,
} as const;

/** Whole days from `today` to `due`: negative once the answer is overdue. */
function daysUntil(due: string, today: string): number {
  return Math.round(
    (Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) /
      86_400_000,
  );
}

export function KvkkTab({
  data,
  kvkk,
  locale,
  propertyId,
}: {
  data: ComplianceViewData;
  kvkk: KvkkData;
  locale: SupportedLocale;
  propertyId: string;
}) {
  return (
    <div className="space-y-6">
      <RequestsCard
        canEdit={data.can.kvkk}
        locale={locale}
        propertyId={propertyId}
        requests={kvkk.requests}
        today={data.today}
      />
      <RetentionCard
        canEdit={data.can.kvkk}
        locale={locale}
        propertyId={propertyId}
        retention={kvkk.retention}
      />
    </div>
  );
}

function RetentionCard({
  canEdit,
  locale,
  propertyId,
  retention,
}: {
  canEdit: boolean;
  locale: SupportedLocale;
  propertyId: string;
  retention: readonly RetentionRow[];
}) {
  const t = useTranslations("compliance.kvkk");
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("retentionTitle")}</CardTitle>
        <CardDescription>{t("retentionIntro")}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("retentionColumns.category")}</TableHead>
              <TableHead>{t("retentionColumns.days")}</TableHead>
              <TableHead>{t("retentionColumns.basis")}</TableHead>
              <TableHead className="text-end">
                {t("retentionColumns.action")}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {RECORD_CATEGORIES.map((category) => {
              const row = retention.find((one) => one.category === category);
              return (
                <TableRow data-testid="kvkk-retention-row" key={category}>
                  <TableCell>{t(`categories.${category}`)}</TableCell>
                  <TableCell>
                    {row ? (
                      t("days", { count: row.retentionDays })
                    ) : (
                      <span className="text-muted-foreground">
                        {t("notSet")}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>{row?.legalBasis ?? ""}</TableCell>
                  <TableCell className="text-end">
                    {canEdit ? (
                      <Button
                        data-testid={`kvkk-retention-edit-${category}`}
                        onClick={() => setEditing(category)}
                        size="sm"
                        type="button"
                        variant="outline"
                      >
                        {row ? t("change") : t("set")}
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
      <RetentionDialog
        category={editing}
        current={retention.find((one) => one.category === editing) ?? null}
        key={editing ?? "closed"}
        locale={locale}
        onClose={() => setEditing(null)}
        propertyId={propertyId}
      />
    </Card>
  );
}

function RetentionDialog({
  category,
  current,
  locale,
  onClose,
  propertyId,
}: {
  category: string | null;
  current: RetentionRow | null;
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
}) {
  const t = useTranslations("compliance.kvkk");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const [days, setDays] = useState(
    current ? String(current.retentionDays) : "",
  );
  const [basis, setBasis] = useState(current?.legalBasis ?? "");

  return (
    <Dialog
      onOpenChange={(open) => (open ? undefined : onClose())}
      open={category !== null}
    >
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!category) return;
            command.run(
              () =>
                setKvkkRetentionAction(locale, propertyId, {
                  category,
                  retentionDays: Number(days),
                  legalBasis: basis,
                }),
              onClose,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {category
                ? t(
                    `categories.${category as (typeof RECORD_CATEGORIES)[number]}`,
                  )
                : ""}
            </DialogTitle>
            <DialogDescription>{t("retentionDialogHint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            <Field htmlFor="kvkk-days" label={t("retentionColumns.days")}>
              <Input
                id="kvkk-days"
                inputMode="numeric"
                max={36500}
                min={1}
                onChange={(event) => setDays(event.target.value)}
                required
                type="number"
                value={days}
              />
            </Field>
            <Field htmlFor="kvkk-basis" label={t("retentionColumns.basis")}>
              <Input
                id="kvkk-basis"
                maxLength={500}
                onChange={(event) => setBasis(event.target.value)}
                required
                value={basis}
              />
            </Field>
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button disabled={command.isPending} type="submit">
              {command.isPending ? c("saving") : c("save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RequestsCard({
  canEdit,
  locale,
  propertyId,
  requests,
  today,
}: {
  canEdit: boolean;
  locale: SupportedLocale;
  propertyId: string;
  requests: readonly KvkkRequestRow[];
  today: string;
}) {
  const t = useTranslations("compliance.kvkk");
  const [opening, setOpening] = useState(false);
  const [answering, setAnswering] = useState<KvkkRequestRow | null>(null);

  function dueText(row: KvkkRequestRow): string {
    if (row.status === "fulfilled" || row.status === "rejected_legal_hold") {
      return formatDate(new Date(`${row.dueOn}T00:00:00Z`), locale, {
        timeZone: "UTC",
      });
    }
    const days = daysUntil(row.dueOn, today);
    if (days < 0) return t("overdue", { count: -days });
    if (days === 0) return t("dueToday");
    return t("dueIn", { count: days });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("requestsTitle")}</CardTitle>
        <CardDescription>{t("requestsIntro")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {requests.length === 0 ? (
          <EmptyState
            description={t("requestsIntro")}
            title={t("requestsEmpty")}
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.guest")}</TableHead>
                <TableHead>{t("columns.type")}</TableHead>
                <TableHead>{t("columns.received")}</TableHead>
                <TableHead>{t("columns.due")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead className="text-end">
                  {t("columns.action")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((row) => {
                const Icon =
                  row.status === "open" && daysUntil(row.dueOn, today) < 0
                    ? CircleAlert
                    : STATUS_ICON[row.status];
                const late =
                  (row.status === "open" || row.status === "in_review") &&
                  daysUntil(row.dueOn, today) < 0;
                return (
                  <TableRow data-testid="kvkk-request-row" key={row.id}>
                    <TableCell className="font-medium">
                      {row.guestName}
                    </TableCell>
                    <TableCell>{t(`types.${row.requestType}`)}</TableCell>
                    <TableCell>
                      {formatDate(
                        new Date(`${row.receivedOn}T00:00:00Z`),
                        locale,
                        { timeZone: "UTC" },
                      )}
                    </TableCell>
                    <TableCell
                      className={
                        late ? "font-medium text-destructive" : undefined
                      }
                    >
                      {dueText(row)}
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        icon={Icon}
                        label={t(`statuses.${row.status}`)}
                        tone={late ? "danger" : STATUS_TONE[row.status]}
                      />
                      {row.resolutionNote ? (
                        <span className="block text-step--1 text-muted-foreground">
                          {row.resolutionNote}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="text-end">
                      {canEdit &&
                      (row.status === "open" || row.status === "in_review") ? (
                        <Button
                          onClick={() => setAnswering(row)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("answer")}
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
        {canEdit ? (
          <Button
            onClick={() => setOpening(true)}
            type="button"
            variant="outline"
          >
            {t("newRequest")}
          </Button>
        ) : null}
      </CardContent>
      {opening ? (
        <NewRequestDialog
          locale={locale}
          onClose={() => setOpening(false)}
          propertyId={propertyId}
          today={today}
        />
      ) : null}
      {answering ? (
        <AnswerDialog
          locale={locale}
          onClose={() => setAnswering(null)}
          propertyId={propertyId}
          row={answering}
        />
      ) : null}
    </Card>
  );
}

function NewRequestDialog({
  locale,
  onClose,
  propertyId,
  today,
}: {
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  today: string;
}) {
  const t = useTranslations("compliance.kvkk");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const search = useComplianceCommand();
  const [text, setText] = useState("");
  const [matches, setMatches] = useState<
    { id: string; fullName: string }[] | null
  >(null);
  const [guest, setGuest] = useState<{ id: string; fullName: string } | null>(
    null,
  );
  const [type, setType] = useState("access");
  const [receivedOn, setReceivedOn] = useState(today);
  const [note, setNote] = useState("");

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!guest) return;
            command.run(
              () =>
                openKvkkRequestAction(locale, propertyId, {
                  guestId: guest.id,
                  requestType: type,
                  receivedOn,
                  note,
                }),
              onClose,
            );
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("newRequest")}</DialogTitle>
            <DialogDescription>{t("newRequestHint")}</DialogDescription>
          </DialogHeader>
          <div className="my-4 grid gap-4">
            {guest ? (
              <p className="flex items-center justify-between gap-3">
                <span className="font-medium" data-testid="kvkk-chosen-guest">
                  {guest.fullName}
                </span>
                <Button
                  onClick={() => setGuest(null)}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {t("changeGuest")}
                </Button>
              </p>
            ) : (
              <div className="grid gap-2">
                <Field htmlFor="kvkk-guest-search" label={t("guestSearch")}>
                  <Input
                    autoFocus
                    id="kvkk-guest-search"
                    onChange={(event) => {
                      const next = event.target.value;
                      setText(next);
                      if (next.trim().length < 2) {
                        setMatches(null);
                        return;
                      }
                      search.run<{ id: string; fullName: string }[]>(
                        () => searchKvkkGuestsAction(locale, propertyId, next),
                        (found) => setMatches(found ?? []),
                      );
                    }}
                    value={text}
                  />
                </Field>
                {matches?.length === 0 ? (
                  <p className="text-step--1 text-muted-foreground">
                    {t("noGuests")}
                  </p>
                ) : null}
                {matches?.map((match) => (
                  <Button
                    key={match.id}
                    onClick={() => setGuest(match)}
                    type="button"
                    variant="outline"
                  >
                    {match.fullName}
                  </Button>
                ))}
              </div>
            )}
            <Field htmlFor="kvkk-type" label={t("columns.type")}>
              <Select onValueChange={setType} value={type}>
                <SelectTrigger id="kvkk-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {REQUEST_TYPES.map((one) => (
                    <SelectItem key={one} value={one}>
                      {t(`types.${one}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field htmlFor="kvkk-received" label={t("columns.received")}>
              <Input
                id="kvkk-received"
                max={today}
                onChange={(event) => setReceivedOn(event.target.value)}
                required
                type="date"
                value={receivedOn}
              />
            </Field>
            <Field htmlFor="kvkk-note" label={t("note")}>
              <Textarea
                id="kvkk-note"
                maxLength={1000}
                onChange={(event) => setNote(event.target.value)}
                value={note}
              />
            </Field>
            {command.failure ? <FormError>{command.failure}</FormError> : null}
          </div>
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              {c("cancel")}
            </Button>
            <Button disabled={command.isPending || !guest} type="submit">
              {t("register")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AnswerDialog({
  locale,
  onClose,
  propertyId,
  row,
}: {
  locale: SupportedLocale;
  onClose: () => void;
  propertyId: string;
  row: KvkkRequestRow;
}) {
  const t = useTranslations("compliance.kvkk");
  const c = useTranslations("compliance.common");
  const command = useComplianceCommand();
  const [decision, setDecision] = useState(
    row.status === "open" ? "in_review" : "fulfilled",
  );
  const [note, setNote] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const needsNote = decision !== "in_review";

  return (
    <Dialog onOpenChange={(open) => (open ? undefined : onClose())} open>
      <DialogContent>
        {result ? (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle>{t("answered")}</DialogTitle>
              <DialogDescription data-testid="kvkk-answer-result">
                {result}
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={onClose} type="button">
                {c("close")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              command.run<{ status: KvkkRequestRow["status"] }>(
                () =>
                  resolveKvkkRequestAction(
                    locale,
                    propertyId,
                    row.id,
                    decision,
                    note,
                  ),
                (answer) => {
                  if (!answer || answer.status === "in_review") {
                    onClose();
                    return;
                  }
                  setResult(t(`results.${answer.status}`));
                },
              );
            }}
          >
            <DialogHeader>
              <DialogTitle>
                {t("answerTitle", {
                  guest: row.guestName,
                  type: t(`types.${row.requestType}`),
                })}
              </DialogTitle>
              <DialogDescription>
                {row.requestType === "erasure"
                  ? t("erasureHint")
                  : t("answerHint")}
              </DialogDescription>
            </DialogHeader>
            <div className="my-4 grid gap-4">
              <Field htmlFor="kvkk-decision" label={t("decision")}>
                <Select onValueChange={setDecision} value={decision}>
                  <SelectTrigger id="kvkk-decision">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {row.status === "open" ? (
                      <SelectItem value="in_review">
                        {t("decisions.in_review")}
                      </SelectItem>
                    ) : null}
                    <SelectItem value="fulfilled">
                      {t("decisions.fulfilled")}
                    </SelectItem>
                    <SelectItem value="rejected">
                      {t("decisions.rejected")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {needsNote ? (
                <Field htmlFor="kvkk-answer-note" label={t("answerNote")}>
                  <Textarea
                    id="kvkk-answer-note"
                    maxLength={500}
                    onChange={(event) => setNote(event.target.value)}
                    required
                    value={note}
                  />
                </Field>
              ) : null}
              {command.failure ? (
                <FormError>{command.failure}</FormError>
              ) : null}
            </div>
            <DialogFooter>
              <Button onClick={onClose} type="button" variant="outline">
                {c("cancel")}
              </Button>
              <Button
                disabled={
                  command.isPending || (needsNote && note.trim().length < 3)
                }
                type="submit"
              >
                {t("submitAnswer")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useState,
} from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type {
  ItemSummary,
  LocationSummary,
  StockCountLine,
  StockCountSheet,
  StockCountSummary,
} from "@ranza/adapter-inventory";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  ArrowButton,
  Button,
  CancelButton,
  Combobox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFacts,
  DialogMasthead,
  DialogNotice,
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
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import {
  cancelCount,
  postCount,
  recordCount,
  startCount,
  type InventoryOutcome,
} from "../../../server/inventory";
import { usePickerLabels } from "../../../lib/picker-labels";
import {
  formatQuantity,
  toMilli,
  toTypedQuantity,
} from "../../../lib/quantity";
import { staffName } from "../../../lib/staff-name";
import { submitWithoutReset } from "../../../lib/submit-without-reset";
import { OutcomeLine } from "./shared";

/** The difference a count would post, against what the ledger holds now. */
function differenceOf(
  line: StockCountLine,
  typed: string,
  locale: SupportedLocale,
) {
  if (typed.trim() === "") return null;
  const counted = toMilli(typed, locale);
  return counted === null ? null : counted - line.currentMilli;
}

function StartCountDialog({
  locations,
  locale,
  onClose,
  onStarted,
}: {
  locations: readonly LocationSummary[];
  locale: SupportedLocale;
  onClose: () => void;
  onStarted: (countId: string) => void;
}) {
  const t = useTranslations("inventory");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    startCount,
    { status: "idle" },
  );
  const [locationId, setLocationId] = useState(locations[0]?.id ?? "");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (outcome.status === "done" && outcome.id) onStarted(outcome.id);
  }, [outcome, onStarted]);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("counts.start")}
            heading={t("counts.startHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="locationId" type="hidden" value={locationId} />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("counts.startDescription")}
            </DialogDescription>
            <DialogSection
              labelFor="count-location"
              title={t("counts.location")}
            >
              <Select onValueChange={setLocationId} value={locationId}>
                <SelectTrigger className={fieldClassName} id="count-location">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {locations.map((place) => (
                    <SelectItem key={place.id} value={place.id}>
                      {place.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogSection>
            <DialogSection
              hint={t("counts.noteHint")}
              labelFor="count-note"
              title={t("counts.note")}
            >
              <Textarea
                aria-describedby="count-note-hint"
                className={textareaClassName}
                id="count-note"
                maxLength={500}
                name="note"
                onChange={(event) => setNote(event.target.value)}
                rows={2}
                value={note}
              />
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending || locationId === ""} type="submit">
              {t("counts.startConfirm")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PostCountDialog({
  sheet,
  differing,
  locale,
  onClose,
  onDone,
}: {
  sheet: StockCountSheet;
  differing: number;
  locale: SupportedLocale;
  onClose: () => void;
  onDone: (adjustments: number) => void;
}) {
  const t = useTranslations("inventory");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    postCount,
    { status: "idle" },
  );

  useEffect(() => {
    if (outcome.status === "done") {
      onDone(outcome.adjustments ?? 0);
      onClose();
    }
  }, [outcome, onDone, onClose]);

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submitWithoutReset(act)}>
          <DialogMasthead
            eyebrow={t("counts.postTitle")}
            heading={t("counts.postHeading")}
            large
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="countId" type="hidden" value={sheet.id} />
          <input name="confirmed" type="hidden" value="true" />
          <DialogBody>
            <DialogDescription className="m-0 py-5 text-sm">
              {t("counts.postDescription")}
            </DialogDescription>
            <DialogSection title={sheet.locationCode}>
              <DialogFacts
                rows={[
                  [
                    t("counts.counted"),
                    t("counts.lines", { count: sheet.countedLines }),
                  ],
                  [
                    t("counts.variance"),
                    t("counts.postSummary", { count: differing }),
                  ],
                ]}
              />
              <div className="mt-3">
                <DialogNotice>{t("counts.previewHint")}</DialogNotice>
              </div>
            </DialogSection>
            <div className="py-3">
              <OutcomeLine outcome={outcome} />
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={onClose} type="button">
              {t("cancel")}
            </CancelButton>
            <ArrowButton disabled={pending} type="submit">
              {t("counts.postConfirm")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * One line of a count. The figure is saved when the field is left, so the
 * person counting moves down the sheet with Tab and never presses Save; the
 * difference is previewed beside it against the ledger as it stands now.
 */
function CountLineRow({
  sheet,
  line,
  locale,
  editable,
}: {
  sheet: StockCountSheet;
  line: StockCountLine;
  locale: SupportedLocale;
  editable: boolean;
}) {
  const t = useTranslations("inventory");
  const units = useTranslations("inventory.units");
  const [outcome, act, pending] = useActionState<InventoryOutcome, FormData>(
    recordCount,
    { status: "idle" },
  );
  const saved =
    line.countedMilli === null ? "" : toTypedQuantity(line.countedMilli);
  const [typed, setTyped] = useState(saved);
  const difference = editable
    ? differenceOf(line, typed, locale)
    : line.varianceMilli;
  const system = editable ? line.currentMilli : (line.systemMilli ?? 0);

  function save() {
    if (typed === saved) return;
    const form = new FormData();
    form.set("locale", locale);
    form.set("countId", sheet.id);
    form.set("itemId", line.itemId);
    form.set("counted", typed);
    startTransition(() => act(form));
  }

  return (
    <TableRow>
      <TableCell>
        <div className="font-medium">{line.itemName}</div>
        <div className="text-step--1 text-muted-foreground">{line.sku}</div>
      </TableCell>
      <TableCell className="text-end tabular-nums">
        {formatQuantity(system, locale)}{" "}
        <span className="text-muted-foreground">{units(line.uom)}</span>
      </TableCell>
      <TableCell className="text-end">
        {editable ? (
          <div className="grid justify-items-end gap-1">
            <Input
              aria-label={t("counts.countedFor", { item: line.itemName })}
              autoComplete="off"
              className="w-28 text-end tabular-nums"
              disabled={pending}
              inputMode="decimal"
              onBlur={save}
              onChange={(event) => setTyped(event.target.value)}
              value={typed}
            />
            {outcome.status !== "idle" && outcome.status !== "done" ? (
              <OutcomeLine outcome={outcome} />
            ) : null}
          </div>
        ) : line.countedMilli === null ? (
          <span className="text-muted-foreground">{t("counts.skipped")}</span>
        ) : (
          <span className="tabular-nums">
            {formatQuantity(line.countedMilli, locale)}
          </span>
        )}
      </TableCell>
      <TableCell
        className={
          difference === null || difference === 0
            ? "text-end tabular-nums text-muted-foreground"
            : difference < 0
              ? "text-end tabular-nums font-medium text-destructive"
              : "text-end tabular-nums font-medium"
        }
      >
        {difference === null
          ? "—"
          : `${difference > 0 ? "+" : ""}${formatQuantity(difference, locale)}`}
      </TableCell>
    </TableRow>
  );
}

function CountSheetView({
  sheet,
  items,
  locale,
  mayManage,
  mayAdjust,
  backHref,
  onPosted,
}: {
  sheet: StockCountSheet;
  items: readonly ItemSummary[];
  locale: SupportedLocale;
  mayManage: boolean;
  mayAdjust: boolean;
  backHref: string;
  onPosted: (adjustments: number) => void;
}) {
  const t = useTranslations("inventory");
  const permissionNames = useTranslations("staff.permissions");
  const pickers = usePickerLabels(t("counts.addItemPlaceholder"));
  const [added, setAdded] = useState<readonly string[]>([]);
  const [posting, setPosting] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelOutcome, cancel, cancelling] = useActionState<
    InventoryOutcome,
    FormData
  >(cancelCount, { status: "idle" });
  const draft = sheet.status === "draft";
  const editable = draft && mayManage;

  const lines = useMemo<StockCountLine[]>(() => {
    const extra = added
      .filter((id) => !sheet.lines.some((line) => line.itemId === id))
      .flatMap((id) => {
        const item = items.find((candidate) => candidate.id === id);
        return item
          ? [
              {
                itemId: item.id,
                sku: item.sku,
                itemName: item.name,
                uom: item.uom,
                countedMilli: null,
                currentMilli: 0,
                systemMilli: null,
                varianceMilli: null,
              },
            ]
          : [];
      });
    return [...sheet.lines, ...extra];
  }, [sheet.lines, added, items]);

  const differing = sheet.lines.filter(
    (line) =>
      line.countedMilli !== null && line.countedMilli !== line.currentMilli,
  ).length;
  const statusWord = t(`counts.${sheet.status}`);

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-3">
        <div>
          <Button asChild className="-ms-3" variant="ghost">
            <Link href={backHref}>{t("counts.sheetBack")}</Link>
          </Button>
          <h2 className="text-step-1 font-normal">
            {sheet.locationCode} · {statusWord}
          </h2>
          <p className="text-step--1 text-muted-foreground">
            {t("counts.started", {
              date: formatDate(sheet.createdAt, locale, {}),
            })}{" "}
            {t("counts.by", { name: staffName(sheet.createdByEmail, "—") })}
            {sheet.note ? ` · ${sheet.note}` : ""}
          </p>
        </div>
        {draft ? (
          <div className="flex flex-wrap items-center gap-2">
            {confirmingCancel ? (
              <form
                action={cancel}
                className="flex flex-wrap items-center gap-2"
              >
                <input name="locale" type="hidden" value={locale} />
                <input name="countId" type="hidden" value={sheet.id} />
                <span className="text-step--1">
                  {t("counts.cancelConfirm")}
                </span>
                <Button
                  disabled={cancelling}
                  size="sm"
                  type="submit"
                  variant="destructive"
                >
                  {t("counts.cancelYes")}
                </Button>
                <Button
                  onClick={() => setConfirmingCancel(false)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  {t("counts.keepCounting")}
                </Button>
              </form>
            ) : mayManage ? (
              <Button onClick={() => setConfirmingCancel(true)} variant="ghost">
                {t("counts.cancel")}
              </Button>
            ) : null}
            {mayAdjust ? (
              <Button
                disabled={sheet.countedLines === 0}
                onClick={() => setPosting(true)}
              >
                {t("counts.post")}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
      <OutcomeLine outcome={cancelOutcome} />
      {draft && !mayAdjust ? (
        <p className="text-step--1 text-muted-foreground">
          {t("counts.mayNotAdjust", {
            permission: permissionNames("adjustInventory"),
          })}
        </p>
      ) : null}
      {draft ? (
        <p className="max-w-prose text-step--1 text-muted-foreground">
          {t("counts.previewHint")}
        </p>
      ) : null}
      {sheet.status === "posted" ? (
        <p className="text-step--1 text-muted-foreground">
          {sheet.postedAt
            ? t("counts.postedOn", {
                date: formatDate(sheet.postedAt, locale, {}),
              })
            : null}{" "}
          {sheet.adjustments !== null
            ? t("counts.adjustments", { count: sheet.adjustments })
            : null}
        </p>
      ) : null}

      {lines.length === 0 ? (
        <EmptyState
          description={t("counts.noLines")}
          title={t("counts.emptyTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("counts.item")}</TableHead>
              <TableHead className="text-end">
                {draft ? t("counts.system") : t("counts.frozen")}
              </TableHead>
              <TableHead className="text-end">{t("counts.counted")}</TableHead>
              <TableHead className="text-end">{t("counts.variance")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lines.map((line) => (
              <CountLineRow
                editable={editable}
                key={line.itemId}
                line={line}
                locale={locale}
                sheet={sheet}
              />
            ))}
          </TableBody>
        </Table>
      )}

      {editable ? (
        <div className="max-w-sm">
          <Combobox
            aria-label={t("counts.addItem")}
            labels={pickers}
            onValueChange={(value) =>
              value === ""
                ? undefined
                : setAdded((current) => [...current, value])
            }
            options={items
              .filter(
                (item) =>
                  item.isActive &&
                  !lines.some((line) => line.itemId === item.id),
              )
              .map((item) => ({
                value: item.id,
                label: `${item.name} · ${item.sku}`,
                keywords: [item.sku],
              }))}
            value=""
          />
        </div>
      ) : null}

      {posting ? (
        <PostCountDialog
          differing={differing}
          locale={locale}
          onClose={() => setPosting(false)}
          onDone={onPosted}
          sheet={sheet}
        />
      ) : null}
    </div>
  );
}

export function CountsTab({
  counts,
  openCount,
  items,
  locations,
  locale,
  mayManage,
  mayAdjust,
  hrefFor,
  onOpenCount,
  onPosted,
}: {
  counts: readonly StockCountSummary[];
  openCount: StockCountSheet | null;
  items: readonly ItemSummary[];
  locations: readonly LocationSummary[];
  locale: SupportedLocale;
  mayManage: boolean;
  mayAdjust: boolean;
  /** The address of the counts tab, with `count` set or cleared. */
  hrefFor: (countId: string | null) => string;
  /** Opens a count's sheet without a page load. */
  onOpenCount: (countId: string) => void;
  onPosted: (adjustments: number) => void;
}) {
  const t = useTranslations("inventory");
  const [starting, setStarting] = useState(false);
  const activeLocations = locations.filter((place) => place.isActive);

  if (openCount) {
    return (
      <CountSheetView
        backHref={hrefFor(null)}
        items={items}
        locale={locale}
        mayAdjust={mayAdjust}
        mayManage={mayManage}
        onPosted={onPosted}
        sheet={openCount}
      />
    );
  }

  const startButton =
    mayManage && activeLocations.length > 0 ? (
      <Button onClick={() => setStarting(true)}>{t("counts.start")}</Button>
    ) : null;

  return (
    <div className="grid gap-6">
      {counts.length > 0 ? (
        <div className="flex justify-end">{startButton}</div>
      ) : null}
      {counts.length === 0 ? (
        <EmptyState
          action={startButton}
          description={t("counts.emptyDescription")}
          title={t("counts.emptyTitle")}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("counts.location")}</TableHead>
              <TableHead>{t("items.status")}</TableHead>
              <TableHead>{t("movements.when")}</TableHead>
              <TableHead>{t("counts.counted")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {counts.map((count) => (
              <TableRow key={count.id}>
                <TableCell className="font-medium">
                  {count.locationCode}
                </TableCell>
                <TableCell
                  className={
                    count.status === "draft"
                      ? "font-medium"
                      : "text-muted-foreground"
                  }
                >
                  {t(`counts.${count.status}`)}
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {formatDate(count.postedAt ?? count.createdAt, locale, {})}{" "}
                  {t("counts.by", {
                    name: staffName(count.createdByEmail, "—"),
                  })}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {count.status === "posted" && count.adjustments !== null
                    ? t("counts.adjustments", { count: count.adjustments })
                    : t("counts.lines", { count: count.countedLines })}
                </TableCell>
                <TableCell className="text-end">
                  <Button asChild size="sm" variant="ghost">
                    <Link href={hrefFor(count.id)}>{t("counts.open")}</Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {starting ? (
        <StartCountDialog
          locale={locale}
          locations={activeLocations}
          onClose={() => setStarting(false)}
          onStarted={(countId) => {
            setStarting(false);
            onOpenCount(countId);
          }}
        />
      ) : null}
    </div>
  );
}

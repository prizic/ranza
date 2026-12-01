"use client";

import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatMoney, type SupportedLocale } from "@ranza/i18n";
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
  TickRow,
  Textarea,
  dialogFrameClassName,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import { parseAmount, toTypedAmount } from "../../../lib/amount";
import type { CommandOutcome } from "../../../server/feature-command";
import { saveOfferAction } from "../../../server/loyalty-actions";
import type { Offer } from "../../../server/loyalty";
import { offerTitle } from "../offer-title";
import {
  OFFER_CATEGORIES,
  isOfferCategory,
  type OfferCategory,
} from "../types";
import { OutcomeError } from "./outcome-error";

interface OffersSectionProps {
  currencyHint: string;
  locale: SupportedLocale;
  mayManage: boolean;
  offers: readonly Offer[];
  propertyId: string;
}

export function OffersSection({
  currencyHint,
  locale,
  mayManage,
  offers,
  propertyId,
}: OffersSectionProps) {
  const t = useTranslations("loyalty.offers");
  const [editing, setEditing] = useState<Offer | "new" | null>(null);

  return (
    <section
      aria-labelledby="loyalty-offers"
      className="scroll-mt-4 space-y-3"
      id="offers"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-step-1 font-semibold" id="loyalty-offers">
            {t("heading")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t("count", { count: offers.length })}
          </p>
        </div>
        {mayManage ? (
          <Button onClick={() => setEditing("new")} type="button">
            <Plus aria-hidden="true" className="size-4" />
            {t("add")}
          </Button>
        ) : null}
      </div>

      {offers.length === 0 ? (
        <EmptyState
          description={mayManage ? t("emptyDescription") : t("emptyReadOnly")}
          title={t("emptyTitle")}
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.title")}</TableHead>
                <TableHead>{t("columns.category")}</TableHead>
                <TableHead className="text-end">{t("columns.price")}</TableHead>
                <TableHead>{t("columns.offered")}</TableHead>
                {mayManage ? (
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {offers.map((offer) => (
                <TableRow key={offer.id}>
                  <TableCell className="font-medium">
                    {offerTitle(offer, locale)}
                    <span className="ms-2 text-step--1 font-normal text-muted-foreground">
                      <bdi>{offer.code}</bdi>
                    </span>
                  </TableCell>
                  <TableCell>{t(`categories.${offer.category}`)}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {formatMoney(offer.priceMinor, offer.currency, locale)}
                  </TableCell>
                  <TableCell>
                    {offer.isActive ? t("offeredYes") : t("offeredNo")}
                  </TableCell>
                  {mayManage ? (
                    <TableCell className="text-end">
                      <Button
                        aria-label={t("editNamed", {
                          name: offerTitle(offer, locale),
                        })}
                        onClick={() => setEditing(offer)}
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
        <OfferDialog
          currencyHint={currencyHint}
          key={editing === "new" ? "new" : editing.id}
          locale={locale}
          offer={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          propertyId={propertyId}
        />
      ) : null}
    </section>
  );
}

function OfferDialog({
  currencyHint,
  locale,
  offer,
  onClose,
  propertyId,
}: {
  currencyHint: string;
  locale: SupportedLocale;
  /** The offer being changed, or null to add one. */
  offer: Offer | null;
  onClose: () => void;
  propertyId: string;
}) {
  const t = useTranslations("loyalty.offers");
  const [code, setCode] = useState(offer?.code ?? "");
  const [category, setCategory] = useState<OfferCategory>(
    offer?.category ?? "amenity",
  );
  const [price, setPrice] = useState(
    offer ? toTypedAmount(offer.priceMinor, offer.currency) : "",
  );
  const [currency, setCurrency] = useState(offer?.currency ?? currencyHint);
  const [titleTr, setTitleTr] = useState(offer?.titleTr ?? "");
  const [titleEn, setTitleEn] = useState(offer?.titleEn ?? "");
  const [titleAr, setTitleAr] = useState(offer?.titleAr ?? "");
  const [descriptionTr, setDescriptionTr] = useState(
    offer?.descriptionTr ?? "",
  );
  const [descriptionEn, setDescriptionEn] = useState(
    offer?.descriptionEn ?? "",
  );
  const [descriptionAr, setDescriptionAr] = useState(
    offer?.descriptionAr ?? "",
  );
  const [isActive, setIsActive] = useState(offer?.isActive ?? true);
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  const parsed = parseAmount(price, currency.toUpperCase(), locale);
  const hasTitle = [titleTr, titleEn, titleAr].some((title) => title.trim());
  const priceFault = price.trim() === "" || parsed.ok ? null : parsed.fault;
  const ready =
    code.trim() !== "" &&
    hasTitle &&
    parsed.ok &&
    parsed.minor > 0 &&
    /^[A-Za-z]{3}$/.test(currency);

  const edited =
    <Value,>(set: (value: Value) => void) =>
    (value: Value) => {
      set(value);
      setOutcome({ status: "idle" });
    };

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || !parsed.ok) return;
    startWorking(async () => {
      const result = await attempt(
        () =>
          saveOfferAction(locale, propertyId, {
            code: code.trim(),
            titleTr,
            titleEn,
            titleAr,
            descriptionTr,
            descriptionEn,
            descriptionAr,
            priceMinor: parsed.minor,
            currency: currency.toUpperCase(),
            category,
            isActive,
          }),
        "loyalty.save_offer_unreachable",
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
            eyebrow={offer ? t("editTitle") : t("addTitle")}
            heading={offer ? offerTitle(offer, locale) : t("addHeading")}
            large
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {t("dialogDescription")}
            </DialogDescription>
            <DialogSection
              hint={offer ? t("codeLockedHint") : t("codeHint")}
              labelFor="offer-code"
              title={t("fields.code")}
            >
              <Input
                aria-describedby="offer-code-hint"
                autoComplete="off"
                className={fieldClassName}
                dir="ltr"
                id="offer-code"
                maxLength={40}
                onChange={(event) => edited(setCode)(event.target.value)}
                readOnly={offer !== null}
                required
                value={code}
              />
            </DialogSection>
            <DialogSection
              labelFor="offer-category"
              title={t("fields.category")}
            >
              <Select
                onValueChange={(value) => {
                  if (isOfferCategory(value)) edited(setCategory)(value);
                }}
                value={category}
              >
                <SelectTrigger className={fieldClassName} id="offer-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {OFFER_CATEGORIES.map((value) => (
                    <SelectItem key={value} value={value}>
                      {t(`categories.${value}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </DialogSection>
            <DialogSection
              hint={t("priceHint")}
              labelFor="offer-price"
              title={t("fields.price")}
            >
              <div className="grid grid-cols-[1fr_6rem] gap-3">
                <Input
                  aria-describedby="offer-price-hint"
                  aria-invalid={priceFault !== null}
                  autoComplete="off"
                  className={fieldClassName}
                  dir="ltr"
                  id="offer-price"
                  inputMode="decimal"
                  onChange={(event) => edited(setPrice)(event.target.value)}
                  required
                  value={price}
                />
                <Input
                  aria-label={t("fields.currency")}
                  autoComplete="off"
                  className={`${fieldClassName} uppercase`}
                  dir="ltr"
                  id="offer-currency"
                  maxLength={3}
                  onChange={(event) => edited(setCurrency)(event.target.value)}
                  required
                  value={currency}
                />
              </div>
              {priceFault ? (
                <p className="m-0 text-step--1 text-destructive" role="alert">
                  {t(`priceFault.${priceFault}`)}
                </p>
              ) : null}
            </DialogSection>
            <DialogSection hint={t("titlesHint")} title={t("fields.titles")}>
              <div className="grid gap-3">
                <Input
                  aria-label={t("fields.titleTr")}
                  autoComplete="off"
                  className={fieldClassName}
                  maxLength={120}
                  onChange={(event) => edited(setTitleTr)(event.target.value)}
                  placeholder={t("fields.titleTr")}
                  value={titleTr}
                />
                <Input
                  aria-label={t("fields.titleEn")}
                  autoComplete="off"
                  className={fieldClassName}
                  maxLength={120}
                  onChange={(event) => edited(setTitleEn)(event.target.value)}
                  placeholder={t("fields.titleEn")}
                  value={titleEn}
                />
                <Input
                  aria-label={t("fields.titleAr")}
                  autoComplete="off"
                  className={fieldClassName}
                  dir="rtl"
                  maxLength={120}
                  onChange={(event) => edited(setTitleAr)(event.target.value)}
                  placeholder={t("fields.titleAr")}
                  value={titleAr}
                />
              </div>
            </DialogSection>
            <DialogSection title={t("fields.descriptions")}>
              <div className="grid gap-3">
                <Textarea
                  aria-label={t("fields.descriptionTr")}
                  className={textareaClassName}
                  maxLength={400}
                  onChange={(event) =>
                    edited(setDescriptionTr)(event.target.value)
                  }
                  placeholder={t("fields.descriptionTr")}
                  value={descriptionTr}
                />
                <Textarea
                  aria-label={t("fields.descriptionEn")}
                  className={textareaClassName}
                  maxLength={400}
                  onChange={(event) =>
                    edited(setDescriptionEn)(event.target.value)
                  }
                  placeholder={t("fields.descriptionEn")}
                  value={descriptionEn}
                />
                <Textarea
                  aria-label={t("fields.descriptionAr")}
                  className={textareaClassName}
                  dir="rtl"
                  maxLength={400}
                  onChange={(event) =>
                    edited(setDescriptionAr)(event.target.value)
                  }
                  placeholder={t("fields.descriptionAr")}
                  value={descriptionAr}
                />
              </div>
            </DialogSection>
            <DialogSection title={t("fields.offered")}>
              <TickRow
                checked={isActive}
                id="offer-active"
                name="isActive"
                onCheckedChange={edited(setIsActive)}
              >
                {t("offeredToggle")}
              </TickRow>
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

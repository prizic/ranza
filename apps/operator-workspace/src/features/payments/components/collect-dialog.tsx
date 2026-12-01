"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import {
  ArrowButton,
  Button,
  CancelButton,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogMasthead,
  DialogTrigger,
  FormError,
  dialogFrameClassName,
} from "@ranza/ui";
import type { SupportedLocale } from "@ranza/i18n";
import { collectOnlinePayment } from "../../../server/payments-actions";
import { SelectField, TextField } from "../../distribution/components/dialog";

/**
 * "Collect online payment": asks the provider for a payment link for this
 * Folio and shows it once it exists. The amount is prefilled with what is due,
 * and the link, not a Folio line, is the result: the line appears only when the
 * provider confirms the money (ADR 0084).
 *
 * The idempotency key is made when the dialog opens and kept until a link is
 * made, so a double click or a retry after a lost answer cannot ask for two.
 */
export function CollectDialog({
  currency,
  defaultAmount,
  folioId,
  gateways,
  locale,
  propertyId,
}: {
  currency: string;
  defaultAmount: string;
  folioId: string;
  gateways: readonly { id: string; label: string }[];
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("payments");
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next);
        setError(null);
        if (!next) {
          setUrl(null);
          setCopied(false);
          setKey(crypto.randomUUID());
        }
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button size="sm" type="button" variant="outline">
          {t("collect.action")}
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form
          className="grid"
          onChange={() => setError(null)}
          onSubmit={(event) => {
            event.preventDefault();
            if (url !== null) return;
            const form = new FormData(event.currentTarget);
            startTransition(async () => {
              const answer = await collectOnlinePayment(form);
              if (answer.outcome === "done") {
                setUrl(answer.url);
                setKey(crypto.randomUUID());
              } else {
                setError(t(`outcome.${answer.outcome}` as never));
              }
            });
          }}
        >
          <DialogMasthead
            art="/illustrations/dialogs/invite.svg"
            eyebrow={t("collect.eyebrow")}
            heading={t("collect.title")}
          />
          <input name="locale" type="hidden" value={locale} />
          <input name="property" type="hidden" value={propertyId} />
          <input name="folio" type="hidden" value={folioId} />
          <input name="currency" type="hidden" value={currency} />
          <input name="key" type="hidden" value={key} />
          <DialogBody>
            {url !== null ? (
              <div className="grid gap-3 py-4">
                <p className="font-medium">{t("collect.linkReady")}</p>
                <code
                  className="block break-all rounded-md bg-muted px-2 py-1 text-xs"
                  dir="ltr"
                >
                  {url}
                </code>
                <p className="text-sm text-muted-foreground">
                  {t("collect.linkHint")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" type="button">
                    <a href={url} rel="noreferrer" target="_blank">
                      {t("collect.open")}
                    </a>
                  </Button>
                  <Button
                    onClick={async () => {
                      await navigator.clipboard.writeText(url);
                      setCopied(true);
                    }}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {copied ? t("collect.copied") : t("collect.copy")}
                  </Button>
                </div>
              </div>
            ) : gateways.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">
                {t("collect.noGateway")}
              </p>
            ) : (
              <>
                <p className="py-3 text-sm text-muted-foreground">
                  {t("collect.hint")}
                </p>
                <SelectField
                  defaultValue={gateways[0]?.id}
                  id="collect-gateway"
                  name="gateway"
                  options={gateways.map((gateway) => ({
                    value: gateway.id,
                    label: gateway.label,
                  }))}
                  title={t("collect.gateway")}
                />
                <TextField
                  defaultValue={defaultAmount}
                  hint={t("collect.amountHint")}
                  id="collect-amount"
                  inputMode="decimal"
                  name="amount"
                  required
                  title={t("collect.amount", { currency })}
                />
                <TextField
                  id="collect-description"
                  maxLength={120}
                  name="description"
                  title={t("collect.description")}
                />
              </>
            )}
            <div aria-live="polite" className="py-4 empty:hidden">
              {error ? <FormError>{error}</FormError> : null}
            </div>
          </DialogBody>
          <DialogActions>
            <CancelButton onClick={() => setOpen(false)} type="button">
              {t("cancel")}
            </CancelButton>
            {url === null && gateways.length > 0 ? (
              <ArrowButton disabled={pending} type="submit">
                {pending ? t("collect.creating") : t("collect.create")}
              </ArrowButton>
            ) : null}
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  Button,
  Checkbox,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Field,
  FormError,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@ranza/ui";
import {
  localizeHref,
  supportedLocales,
  type SupportedLocale,
} from "@ranza/i18n";
import type { Labelled } from "../../../../lib/labels";
import type { ActionFailure } from "../../../../server/operator-actions";
import { createOrganizationAction } from "../actions";

interface Catalogue {
  modules: Labelled[];
  capabilities: Labelled[];
  defaultModules: string[];
  defaultCapabilities: string[];
  reasonMin: number;
  reasonMax: number;
}

interface Created {
  organizationId: string;
  name: string;
  invitationUrl: string | null;
  invitationRequested: boolean;
  invitationExpiresAt: string | null;
}

/**
 * Creating an Organization: its first Property, its subscription and modules,
 * and the invitation to its Owner, as one recorded act. It is a form in a dialog
 * and not a page because the operator arrives from the list and returns to it.
 *
 * The invitation link is the one thing here that exists exactly once. The
 * server returns it in this response and keeps only its fingerprint, so the
 * result screen is the only chance to copy it — it says so, and offers the copy
 * as a button because a link selected by hand is a link half-copied.
 */
export function CreateOrganizationDialog({
  catalogue,
  locale,
}: {
  catalogue: Catalogue;
  locale: SupportedLocale;
}) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | "short" | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [copied, setCopied] = useState<"yes" | "no" | null>(null);
  const [modules, setModules] = useState(new Set(catalogue.defaultModules));
  const [capabilities, setCapabilities] = useState(
    new Set(catalogue.defaultCapabilities),
  );
  const [language, setLanguage] = useState<string>(locale);
  const [subscription, setSubscription] = useState("trialing");

  function change(next: boolean) {
    setOpen(next);
    if (!next) {
      setFailure(null);
      setCreated(null);
      setCopied(null);
    }
  }

  function toggle(
    set: Set<string>,
    update: (next: Set<string>) => void,
    key: string,
    on: boolean,
  ) {
    const next = new Set(set);
    if (on) next.add(key);
    else next.delete(key);
    update(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    if (text("reason").trim().length < catalogue.reasonMin) {
      setFailure("short");
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      const answer = await createOrganizationAction({
        organizationName: text("organizationName"),
        defaultLocale: language,
        propertyName: text("propertyName"),
        timezone: text("timezone"),
        currency: text("currency").trim().toUpperCase(),
        subscriptionStatus: subscription,
        entitlements: [...modules],
        capabilities: [...capabilities],
        ownerEmail: text("ownerEmail"),
        reason: text("reason"),
      });
      if (answer.ok) {
        setCreated({
          organizationId: answer.organizationId,
          name: text("organizationName").trim(),
          invitationUrl: answer.invitationUrl,
          invitationRequested: answer.invitationRequested,
          invitationExpiresAt: answer.invitationExpiresAt,
        });
        router.refresh();
      } else {
        setFailure(answer.failure);
      }
    } catch (error) {
      console.error("create organization did not answer", error);
      setFailure("unavailable");
    } finally {
      setPending(false);
    }
  }

  async function copyLink(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch (error) {
      console.error("invitation link could not be copied", error);
      setCopied("no");
    }
  }

  const invitationUrl = created?.invitationUrl ?? null;

  return (
    <Dialog onOpenChange={change} open={open}>
      <DialogTrigger asChild>
        <Button>
          <Plus aria-hidden="true" />
          {t("newOrganization")}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        {created ? (
          <div className="grid gap-5">
            <DialogHeader>
              <DialogTitle>
                {t("createdTitle", { name: created.name })}
              </DialogTitle>
              <DialogDescription>{t("createdBody")}</DialogDescription>
            </DialogHeader>
            {invitationUrl ? (
              <div className="grid gap-2">
                <Label htmlFor="invitation-link">{t("invitationLink")}</Label>
                <Input
                  dir="ltr"
                  id="invitation-link"
                  onFocus={(event) => event.currentTarget.select()}
                  readOnly
                  value={invitationUrl}
                />
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    onClick={() => copyLink(invitationUrl)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {t("copyLink")}
                  </Button>
                  <span
                    aria-live="polite"
                    className="text-sm text-muted-foreground"
                  >
                    {copied === "yes"
                      ? t("copiedLink")
                      : copied === "no"
                        ? t("copyFailed")
                        : null}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {t("invitationOnce", {
                    date: created.invitationExpiresAt
                      ? new Date(
                          created.invitationExpiresAt,
                        ).toLocaleDateString(locale, {
                          dateStyle: "medium",
                          timeZone: "UTC",
                        })
                      : "",
                  })}
                </p>
              </div>
            ) : created.invitationRequested ? (
              <FormError>{t("invitationNoOrigin")}</FormError>
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("invitationNone")}
              </p>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  {t("close")}
                </Button>
              </DialogClose>
              <Button
                onClick={() =>
                  router.push(
                    localizeHref(
                      locale,
                      `organizations/${created.organizationId}`,
                    ),
                  )
                }
                type="button"
              >
                {t("openOrganization")}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form className="grid gap-5" noValidate onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>{t("createTitle")}</DialogTitle>
              <DialogDescription>{t("createSummary")}</DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                htmlFor="organizationName"
                label={t("fieldOrganizationName")}
              >
                <Input
                  autoComplete="off"
                  id="organizationName"
                  name="organizationName"
                  required
                />
              </Field>
              <Field htmlFor="propertyName" label={t("fieldPropertyName")}>
                <Input
                  autoComplete="off"
                  id="propertyName"
                  name="propertyName"
                  required
                />
              </Field>
              <Field htmlFor="timezone" label={t("fieldTimezone")}>
                <Input
                  defaultValue="Europe/Istanbul"
                  dir="ltr"
                  id="timezone"
                  name="timezone"
                  required
                />
              </Field>
              <Field htmlFor="currency" label={t("fieldCurrency")}>
                <Input
                  defaultValue="TRY"
                  dir="ltr"
                  id="currency"
                  maxLength={3}
                  name="currency"
                  required
                />
              </Field>
              <Field htmlFor="language" label={t("fieldDefaultLanguage")}>
                <Select onValueChange={setLanguage} value={language}>
                  <SelectTrigger className="w-full" id="language">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {supportedLocales.map((code) => (
                      <SelectItem key={code} value={code}>
                        {code.toUpperCase()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field htmlFor="subscription" label={t("fieldSubscription")}>
                <Select onValueChange={setSubscription} value={subscription}>
                  <SelectTrigger className="w-full" id="subscription">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="trialing">
                      {t("subscriptionStatus.trialing")}
                    </SelectItem>
                    <SelectItem value="active">
                      {t("subscriptionStatus.active")}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field
                hint={t("ownerEmailHint")}
                htmlFor="ownerEmail"
                label={t("fieldOwnerEmail")}
              >
                <Input
                  aria-describedby="ownerEmail-hint"
                  autoComplete="off"
                  dir="ltr"
                  id="ownerEmail"
                  name="ownerEmail"
                  type="email"
                />
              </Field>
            </div>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">
                {t("fieldModules")}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalogue.modules.map(({ key, label }) => (
                  <div className="flex items-center gap-2" key={key}>
                    <Checkbox
                      checked={modules.has(key)}
                      id={`module-${key}`}
                      onCheckedChange={(on) =>
                        toggle(modules, setModules, key, on === true)
                      }
                    />
                    <Label className="font-normal" htmlFor={`module-${key}`}>
                      {label}
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>

            <fieldset className="grid gap-2">
              <legend className="mb-1 text-sm font-medium">
                {t("fieldCapabilities")}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {catalogue.capabilities.map(({ key, label }) => (
                  <div className="flex items-center gap-2" key={key}>
                    <Checkbox
                      checked={capabilities.has(key)}
                      id={`capability-${key}`}
                      onCheckedChange={(on) =>
                        toggle(capabilities, setCapabilities, key, on === true)
                      }
                    />
                    <Label
                      className="font-normal"
                      htmlFor={`capability-${key}`}
                    >
                      {label}
                    </Label>
                  </div>
                ))}
              </div>
            </fieldset>

            <Field
              hint={t("reasonHint", { min: catalogue.reasonMin })}
              htmlFor="reason"
              label={t("reasonLabel")}
            >
              <Textarea
                aria-describedby="reason-hint"
                aria-invalid={failure === "short" || undefined}
                id="reason"
                maxLength={catalogue.reasonMax}
                name="reason"
                required
                rows={2}
              />
            </Field>

            {failure ? (
              <FormError>
                {failure === "short"
                  ? t("reasonTooShort", { min: catalogue.reasonMin })
                  : t(`failure.${failure}`, { min: catalogue.reasonMin })}
              </FormError>
            ) : null}

            <DialogFooter>
              <DialogClose asChild>
                <Button type="button" variant="ghost">
                  {t("cancel")}
                </Button>
              </DialogClose>
              <Button disabled={pending} type="submit">
                {pending ? t("creating") : t("create")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

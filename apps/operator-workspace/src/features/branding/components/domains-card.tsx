"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Globe } from "lucide-react";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Field,
  FormError,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import {
  addBrandDomain,
  disableBrandDomain,
  verifyBrandDomain,
  type BrandingOutcome,
} from "../../../server/branding";
import type { BrandSettings } from "../../../server/viewer";
import { SettingsCard } from "../../configuration/components/settings-card";

const IDLE: BrandingOutcome = { status: "idle" };

/**
 * Custom domains (blueprint 8, ADR 0081): the Portal on an Organization's own
 * address. A name is only claimed when it is added; it serves the brand once the
 * TXT record below it is published and Verify finds it. Ranza checks the record
 * itself, so there is nothing to trust in what this screen says about it.
 *
 * Disabling is the one way to take a name back: it is never deleted, because
 * the audit record names it.
 */
export function DomainsCard({
  canManage,
  domains,
  locale,
  propertyId,
}: {
  canManage: boolean;
  domains: BrandSettings["domains"];
  locale: SupportedLocale;
  propertyId: string;
}) {
  const t = useTranslations("brandingPresentation.domains");
  const [hostname, setHostname] = useState("");
  const [outcome, setOutcome] = useState<BrandingOutcome>(IDLE);
  const [working, setWorking] = useState<string | null>(null);
  const [pending, startWorking] = useTransition();

  function post(
    key: string,
    action: (
      previous: BrandingOutcome,
      form: FormData,
    ) => Promise<BrandingOutcome>,
    fields: Record<string, string>,
    done?: (answer: BrandingOutcome) => void,
  ) {
    const data = new FormData();
    data.set("locale", locale);
    data.set("propertyId", propertyId);
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    setWorking(key);
    startWorking(async () => {
      const answer = await action(IDLE, data);
      startWorking(() => {
        setOutcome(answer);
        setWorking(null);
        done?.(answer);
      });
    });
  }

  return (
    <SettingsCard hint={t("hint")} icon={Globe} id="domains" title={t("title")}>
      <div className="grid gap-6">
        {domains.length === 0 ? (
          <p className="text-step--1 text-muted-foreground">{t("empty")}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columns.hostname")}</TableHead>
                <TableHead>{t("columns.status")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("columns.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {domains.map((domain) => (
                <TableRow key={domain.id}>
                  <TableCell className="align-top">
                    <bdi className="font-mono text-step--1">
                      {domain.hostname}
                    </bdi>
                    {domain.status === "pending_dns" ? (
                      <DnsRecord
                        name={domain.record.name}
                        value={domain.record.value}
                      />
                    ) : null}
                  </TableCell>
                  <TableCell className="align-top text-step--1">
                    {t(`status.${domain.status}`)}
                  </TableCell>
                  <TableCell className="align-top">
                    {canManage && domain.status !== "disabled" ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        {domain.status === "pending_dns" ? (
                          <Button
                            aria-label={t("verifyFor", {
                              hostname: domain.hostname,
                            })}
                            disabled={pending}
                            onClick={() =>
                              post(`verify:${domain.id}`, verifyBrandDomain, {
                                domainId: domain.id,
                              })
                            }
                            size="sm"
                            type="button"
                          >
                            {working === `verify:${domain.id}`
                              ? t("verifying")
                              : t("verify")}
                          </Button>
                        ) : null}
                        <Button
                          aria-label={t("disableFor", {
                            hostname: domain.hostname,
                          })}
                          disabled={pending}
                          onClick={() =>
                            post(`disable:${domain.id}`, disableBrandDomain, {
                              domainId: domain.id,
                            })
                          }
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          {t("disable")}
                        </Button>
                      </div>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        {canManage ? (
          <form
            className="flex flex-wrap items-end gap-3"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (hostname.trim() === "" || pending) return;
              post(
                "add",
                addBrandDomain,
                { hostname: hostname.trim() },
                (answer) => {
                  if (answer.status === "domainAdded") setHostname("");
                },
              );
            }}
          >
            <div className="min-w-64 flex-1">
              <Field
                hint={t("hostnameHint")}
                htmlFor="domain-hostname"
                label={t("hostname")}
              >
                <Input
                  aria-describedby="domain-hostname-hint"
                  autoCapitalize="none"
                  autoComplete="off"
                  dir="ltr"
                  id="domain-hostname"
                  inputMode="url"
                  maxLength={253}
                  onChange={(event) => {
                    setHostname(event.target.value);
                    setOutcome(IDLE);
                  }}
                  spellCheck={false}
                  value={hostname}
                />
              </Field>
            </div>
            <Button disabled={hostname.trim() === "" || pending} type="submit">
              {working === "add" ? t("adding") : t("add")}
            </Button>
          </form>
        ) : null}

        <div aria-live="polite">
          <DomainOutcome outcome={outcome} />
        </div>
      </div>
    </SettingsCard>
  );
}

/** The TXT record to publish, each part with its own Copy button. */
function DnsRecord({ name, value }: { name: string; value: string }) {
  const t = useTranslations("brandingPresentation.domains");
  return (
    <div className="mt-3 grid gap-2 rounded-lg border bg-muted/40 p-3">
      <p className="text-step--1 font-medium">{t("recordTitle")}</p>
      <p className="text-step--1 text-muted-foreground">{t("recordType")}</p>
      <CopyRow label={t("recordName")} value={name} />
      <CopyRow label={t("recordValue")} value={value} />
    </div>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useTranslations("brandingPresentation.domains");
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (error: unknown) {
      // Said on the screen: the value is selectable beside the button, so the
      // person can still take it by hand. Reported, because a browser that
      // refuses the clipboard is worth knowing about.
      console.error("branding.copy_failed", { label }, error);
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="w-14 shrink-0 text-step--1 text-muted-foreground">
        {label}
      </span>
      <bdi
        className="min-w-0 flex-1 font-mono text-step--1 break-all select-all"
        dir="ltr"
      >
        {value}
      </bdi>
      <Button
        aria-label={t("copyField", { field: label })}
        onClick={copy}
        size="sm"
        type="button"
        variant="outline"
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? t("copied") : t("copy")}
      </Button>
    </div>
  );
}

function DomainOutcome({ outcome }: { outcome: BrandingOutcome }) {
  const t = useTranslations("brandingPresentation.domains");
  switch (outcome.status) {
    case "domainAdded":
      return <p className="text-step--1 text-success">{t("added")}</p>;
    case "domainVerified":
      return <p className="text-step--1 text-success">{t("verified")}</p>;
    case "domainDisabled":
      return <p className="text-step--1 text-success">{t("disabled")}</p>;
    case "domainNotFound":
      return <FormError>{t("notFound")}</FormError>;
    case "domainTaken":
      return <FormError>{t("taken")}</FormError>;
    case "dnsUnavailable":
      return <FormError>{t("dnsUnavailable")}</FormError>;
    case "refused":
      return <FormError>{t("refused")}</FormError>;
    case "invalid":
      return <FormError>{t("invalid")}</FormError>;
    case "error":
      return <FormError>{t("failed")}</FormError>;
    default:
      return null;
  }
}

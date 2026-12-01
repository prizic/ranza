"use client";

import { useState, useTransition } from "react";
import { ExternalLink, KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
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
  EmptyState,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import type { ApiKeyRecord } from "../../../server/api-keys";
import { revokeApiKeyAction } from "../../../server/api-key-actions";
import type { CommandOutcome } from "../../../server/feature-command";
import { isApiScope, scopeKey } from "../types";
import { ApiKeyOutcomeError } from "./api-key-outcome-error";
import { IssueKeyDialog } from "./issue-key-dialog";

/** The address the API describes itself at; it carries no locale and no Property. */
const OPENAPI_PATH = "/api/v1/openapi.json";

interface ApiKeysSectionProps {
  keys: readonly ApiKeyRecord[];
  locale: SupportedLocale;
  propertyId: string;
  /** The Property's own clock, which "last used" is told in. */
  timeZone: string;
}

type KeyState = "active" | "revoked" | "expired";

function stateOf(key: ApiKeyRecord, now: number): KeyState {
  if (key.status === "revoked") return "revoked";
  return key.expiresAt !== null && new Date(key.expiresAt).getTime() <= now
    ? "expired"
    : "active";
}

/**
 * The Organization's API keys, for someone who may issue and revoke them.
 *
 * A key's raw value is shown once, when it is issued, and never again: the list
 * has its display prefix, what it may do and when it last did something.
 */
export function ApiKeysSection({
  keys,
  locale,
  propertyId,
  timeZone,
}: ApiKeysSectionProps) {
  const t = useTranslations("integrations.apiKeys");
  const [revoking, setRevoking] = useState<ApiKeyRecord | null>(null);
  const now = Date.now();
  const todayUtc = new Date(now).toISOString().slice(0, 10);

  const instant = (at: Date) =>
    formatDate(new Date(at), locale, {
      hour: "2-digit",
      hourCycle: "h23",
      minute: "2-digit",
      timeZone,
    });
  const utcDay = (at: Date) =>
    formatDate(new Date(at), locale, { timeZone: "UTC" });

  return (
    <section
      aria-labelledby="api-keys-heading"
      className="scroll-mt-4 space-y-4"
      id="api-keys"
    >
      {/* One dialog, in one place, whether or not there are keys yet: the new
          key lives in its state until it is copied, and moving it in the tree
          when the first key appears would drop the only copy. */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-prose">
          <h2
            className="flex items-center gap-2 text-step-0 font-semibold"
            id="api-keys-heading"
          >
            <KeyRound aria-hidden="true" className="size-4 text-primary" />
            {t("heading")}
          </h2>
          <p className="mt-0.5 text-step--1 text-muted-foreground">
            {t("description")}
          </p>
          <p className="mt-1 text-step--1">
            <a
              className="inline-flex items-center gap-1 font-semibold text-primary underline-offset-4 hover:underline"
              href={OPENAPI_PATH}
              rel="noopener"
              target="_blank"
            >
              {t("reference")}
              <ExternalLink aria-hidden="true" className="size-3.5" />
            </a>
            <span className="ms-2 text-muted-foreground">
              {t("referenceHint")}
            </span>
          </p>
        </div>
        <IssueKeyDialog
          locale={locale}
          propertyId={propertyId}
          todayUtc={todayUtc}
        />
      </div>

      {keys.length === 0 ? (
        <EmptyState
          description={t("emptyDescription")}
          title={t("emptyTitle")}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {t("count", { count: keys.length })}
          </p>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("columns.name")}</TableHead>
                  <TableHead>{t("columns.scopes")}</TableHead>
                  <TableHead>{t("columns.lastUsed")}</TableHead>
                  <TableHead>{t("columns.expires")}</TableHead>
                  <TableHead>{t("columns.status")}</TableHead>
                  <TableHead>
                    <span className="sr-only">{t("columns.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {keys.map((key) => {
                  const state = stateOf(key, now);
                  return (
                    <TableRow
                      className={
                        state === "active" ? undefined : "text-muted-foreground"
                      }
                      data-testid="api-key-row"
                      key={key.id}
                    >
                      <TableCell className="font-medium">
                        {key.name}
                        <code
                          className="block text-step--1 font-normal text-muted-foreground"
                          dir="ltr"
                        >
                          {key.keyPrefix}…
                        </code>
                      </TableCell>
                      <TableCell>
                        <ul className="m-0 list-none p-0 text-step--1">
                          {key.scopes.map((scope) => (
                            <li key={scope}>
                              {isApiScope(scope)
                                ? t(`scopes.${scopeKey(scope)}`)
                                : scope}
                            </li>
                          ))}
                        </ul>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {key.lastUsedAt
                          ? instant(key.lastUsedAt)
                          : t("neverUsed")}
                      </TableCell>
                      <TableCell>
                        {key.expiresAt
                          ? t("expiresAtEnd", { date: utcDay(key.expiresAt) })
                          : t("neverExpires")}
                      </TableCell>
                      <TableCell>
                        {t(`status.${state}`)}
                        {key.revokedAt ? (
                          <span className="block text-step--1">
                            {t("revokedOn", { date: instant(key.revokedAt) })}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-end">
                        {key.status === "active" ? (
                          <Button
                            aria-label={t("revokeNamed", { name: key.name })}
                            onClick={() => setRevoking(key)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            {t("revoke")}
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {revoking ? (
        <RevokeKeyDialog
          apiKey={revoking}
          locale={locale}
          onClose={() => setRevoking(null)}
          propertyId={propertyId}
        />
      ) : null}
    </section>
  );
}

function RevokeKeyDialog({
  apiKey,
  locale,
  onClose,
  propertyId,
}: {
  apiKey: ApiKeyRecord;
  locale: string;
  onClose: () => void;
  propertyId: string;
}) {
  const t = useTranslations("integrations.apiKeys");
  const [outcome, setOutcome] = useState<CommandOutcome>({ status: "idle" });
  const [pending, startWorking] = useTransition();

  function revoke() {
    startWorking(async () => {
      const result = await attempt(
        () => revokeApiKeyAction(locale, propertyId, apiKey.id),
        "integrations.revoke_api_key_unreachable",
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
        <DialogMasthead
          eyebrow={t("revokeTitle")}
          facts={`${apiKey.keyPrefix}…`}
          heading={apiKey.name}
        />
        <DialogBody simple>
          <DialogDescription className="m-0 text-sm">
            {t("revokeDescription", { name: apiKey.name })}
          </DialogDescription>
          <div aria-live="polite">
            <ApiKeyOutcomeError outcome={outcome} />
          </div>
        </DialogBody>
        <DialogActions>
          <CancelButton disabled={pending} onClick={onClose} type="button">
            {t("cancel")}
          </CancelButton>
          <ArrowButton
            disabled={pending}
            onClick={revoke}
            tone="danger"
            type="button"
          >
            {pending ? t("revoking") : t("revokeConfirm")}
          </ArrowButton>
        </DialogActions>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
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
  DialogTrigger,
  Input,
  TickRow,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import { attempt } from "../../../lib/command-attempt";
import { createApiKeyAction } from "../../../server/api-key-actions";
import type { ApiKeyOutcome } from "../../../server/api-key-actions";
import { API_SCOPES, scopeKey } from "../types";
import { ApiKeyOutcomeError } from "./api-key-outcome-error";

interface IssueKeyDialogProps {
  locale: string;
  propertyId: string;
  /** The Organization's own today in UTC, `YYYY-MM-DD`: the earliest day a key can expire on. */
  todayUtc: string;
}

/**
 * Issues an API key, and shows it once.
 *
 * Once is literal, as for a webhook's signing secret: the key is held in this
 * component's state from the moment the server returns it until the person says
 * they have copied it, and nothing else can show it again. While it is on screen
 * the dialog cannot be dismissed by an outside click, Escape or a close button,
 * because a stray click would lose the only copy there is. The dialog sits in
 * one place in the tree, whether or not there are keys yet, for the same reason.
 */
export function IssueKeyDialog({
  locale,
  propertyId,
  todayUtc,
}: IssueKeyDialogProps) {
  const t = useTranslations("integrations.apiKeys");
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<readonly string[]>([]);
  const [expiresOn, setExpiresOn] = useState("");
  const [outcome, setOutcome] = useState<ApiKeyOutcome>({ status: "idle" });
  const [rawKey, setRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startWorking] = useTransition();

  function reset() {
    setName("");
    setScopes([]);
    setExpiresOn("");
    setOutcome({ status: "idle" });
    setRawKey(null);
    setCopied(false);
  }

  function toggle(scope: string, checked: boolean) {
    setOutcome({ status: "idle" });
    setScopes((current) =>
      checked
        ? [...current, scope]
        : current.filter((existing) => existing !== scope),
    );
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startWorking(async () => {
      const result = await attempt(
        () =>
          createApiKeyAction(locale, propertyId, {
            name: name.trim(),
            scopes,
            expiresOn: expiresOn === "" ? null : expiresOn,
          }),
        "integrations.create_api_key_unreachable",
      );
      if (result.status === "created") {
        setRawKey(result.rawKey);
        setOutcome({ status: "done" });
        return;
      }
      setOutcome(result);
    });
  }

  async function copy() {
    if (rawKey === null) return;
    try {
      await navigator.clipboard.writeText(rawKey);
      setCopied(true);
    } catch (error: unknown) {
      console.error("integrations.copy_api_key_failed", error);
    }
  }

  const showingKey = rawKey !== null;
  const expiryValid = expiresOn === "" || expiresOn >= todayUtc;
  const ready = name.trim() !== "" && scopes.length > 0 && expiryValid;
  const failure =
    outcome.status === "created" || outcome.status === "done" ? null : outcome;

  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next && showingKey) return;
        setOpen(next);
        if (!next) reset();
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button type="button">
          <Plus aria-hidden="true" className="size-4" />
          {t("issue")}
        </Button>
      </DialogTrigger>
      <DialogContent
        className={dialogFrameClassName("medium")}
        onEscapeKeyDown={(event) => {
          if (showingKey) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (showingKey) event.preventDefault();
        }}
        showCloseButton={!showingKey}
      >
        {showingKey ? (
          <>
            <DialogMasthead eyebrow={t("keyTitle")} heading={name} />
            <DialogBody simple>
              <DialogDescription className="m-0 text-sm">
                {t("keyWarning")}
              </DialogDescription>
              <code
                className="rounded-2xl border-[1.5px] border-foreground/25 bg-muted px-4 py-3 font-mono text-step--1 break-all select-all"
                data-testid="api-key-raw"
                dir="ltr"
              >
                {rawKey}
              </code>
              <div>
                <Button
                  onClick={copy}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {copied ? (
                    <Check aria-hidden="true" className="size-4" />
                  ) : (
                    <Copy aria-hidden="true" className="size-4" />
                  )}
                  {copied ? t("keyCopied") : t("keyCopy")}
                </Button>
              </div>
              <p className="m-0 text-sm text-muted-foreground">{t("keyUse")}</p>
            </DialogBody>
            <DialogActions>
              <ArrowButton
                data-testid="api-key-done"
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
                type="button"
              >
                {t("keyDone")}
              </ArrowButton>
            </DialogActions>
          </>
        ) : (
          <form className="grid" onSubmit={submit}>
            <DialogMasthead
              eyebrow={t("issueTitle")}
              heading={t("issueHeading")}
              large
            />
            <DialogBody>
              <DialogDescription className="sr-only">
                {t("issueDescription")}
              </DialogDescription>
              <DialogSection
                hint={t("nameHint")}
                labelFor="api-key-name"
                title={t("nameLabel")}
              >
                <Input
                  aria-describedby="api-key-name-hint"
                  autoComplete="off"
                  className={fieldClassName}
                  id="api-key-name"
                  maxLength={80}
                  onChange={(event) => {
                    setName(event.target.value);
                    setOutcome({ status: "idle" });
                  }}
                  placeholder={t("namePlaceholder")}
                  required
                  value={name}
                />
              </DialogSection>
              <DialogSection hint={t("scopesHint")} title={t("scopesLabel")}>
                <div className="grid gap-2">
                  {API_SCOPES.map((scope) => (
                    <TickRow
                      checked={scopes.includes(scope)}
                      id={`api-key-scope-${scope.replace(":", "-")}`}
                      key={scope}
                      name="scope"
                      onCheckedChange={(checked) => toggle(scope, checked)}
                      value={scope}
                    >
                      {t(`scopes.${scopeKey(scope)}`)}
                    </TickRow>
                  ))}
                </div>
              </DialogSection>
              <DialogSection
                hint={t("expiryHint")}
                labelFor="api-key-expiry"
                title={t("expiryLabel")}
              >
                <Input
                  aria-describedby="api-key-expiry-hint"
                  aria-invalid={!expiryValid}
                  className={fieldClassName}
                  id="api-key-expiry"
                  min={todayUtc}
                  onChange={(event) => {
                    setExpiresOn(event.target.value);
                    setOutcome({ status: "idle" });
                  }}
                  type="date"
                  value={expiresOn}
                />
              </DialogSection>
              {failure ? (
                <div aria-live="polite" className="py-5">
                  <ApiKeyOutcomeError outcome={failure} />
                </div>
              ) : null}
            </DialogBody>
            <DialogActions hint={ready ? null : t("missing")}>
              <CancelButton
                disabled={pending}
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
                type="button"
              >
                {t("cancel")}
              </CancelButton>
              <ArrowButton disabled={pending || !ready} type="submit">
                {pending ? t("issuing") : t("issueSubmit")}
              </ArrowButton>
            </DialogActions>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

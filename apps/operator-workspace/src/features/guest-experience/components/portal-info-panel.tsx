"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import type { PortalInfoFields } from "@ranza/guest-services";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Field,
  Input,
  Textarea,
  fieldClassName,
  textareaClassName,
} from "@ranza/ui";
import type { DeskOutcome } from "../../../server/desk-outcome";
import { savePortalInformation } from "../../../server/notices";
import { DeskFailure } from "../../portal-desk/desk-failure";

type FieldName = keyof PortalInfoFields;

// Restated from `PORTAL_INFO_LIMITS` in `@ranza/guest-services`: that entry
// point carries the database client.
const LIMITS: Record<FieldName, number> = {
  wifiSsid: 64,
  wifiPassword: 128,
  frontDeskPhone: 40,
  emergencyPhone: 40,
  checkInInstructions: 2000,
  houseRules: 4000,
};

const SHORT_FIELDS: readonly FieldName[] = [
  "wifiSsid",
  "wifiPassword",
  "frontDeskPhone",
  "emergencyPhone",
];
const LONG_FIELDS: readonly FieldName[] = ["checkInInstructions", "houseRules"];

const asText = (fields: PortalInfoFields): Record<FieldName, string> => ({
  wifiSsid: fields.wifiSsid ?? "",
  wifiPassword: fields.wifiPassword ?? "",
  frontDeskPhone: fields.frontDeskPhone ?? "",
  emergencyPhone: fields.emergencyPhone ?? "",
  checkInInstructions: fields.checkInInstructions ?? "",
  houseRules: fields.houseRules ?? "",
});

/**
 * What a Property tells every Resident: the Wi-Fi, two phone numbers, how to
 * check in and the house rules (RANZ-97).
 *
 * Somebody who may configure the Property gets the form; anybody else gets what
 * the Residents see, as text. Which of the two is a permission the database
 * also enforces on the write, so a form shown by mistake would be refused, not
 * saved. The form saves the whole set at once, as the module does: a field left
 * empty is cleared.
 */
export function PortalInfoPanel({
  fields,
  locale,
  mayEdit,
  propertyId,
}: {
  fields: PortalInfoFields;
  locale: SupportedLocale;
  mayEdit: boolean;
  propertyId: string;
}) {
  const t = useTranslations("portalDesk.portalInfo");
  const common = useTranslations("portalDesk.common");
  const notices = useTranslations("portalDesk.notices");
  const saved = asText(fields);
  const [draft, setDraft] = useState(saved);
  const [outcome, setOutcome] = useState<DeskOutcome | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty = (Object.keys(saved) as FieldName[]).some(
    (name) => draft[name] !== saved[name],
  );
  const empty = (Object.keys(saved) as FieldName[]).every(
    (name) => saved[name] === "",
  );

  function submit() {
    if (!dirty || pending) return;
    startTransition(async () => {
      setOutcome(
        await savePortalInformation({
          locale,
          propertyId,
          fields: {
            wifiSsid: draft.wifiSsid,
            wifiPassword: draft.wifiPassword,
            frontDeskPhone: draft.frontDeskPhone,
            emergencyPhone: draft.emergencyPhone,
            checkInInstructions: draft.checkInInstructions,
            houseRules: draft.houseRules,
          },
        }),
      );
    });
  }

  const failure =
    outcome?.status === "invalid" &&
    outcome.field !== undefined &&
    outcome.field in LIMITS
      ? {
          invalid: notices("tooLong", {
            label: t(outcome.field as FieldName),
          }),
        }
      : {};

  return (
    <div className="grid max-w-3xl gap-6">
      <div className="grid max-w-prose gap-1">
        <h2 className="text-step-1 font-normal">{t("heading")}</h2>
        <p className="m-0 text-muted-foreground">{t("lead")}</p>
      </div>

      {mayEdit ? (
        <form
          className="grid gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            {SHORT_FIELDS.map((name) => (
              <Field
                {...(name === "wifiPassword"
                  ? { hint: t("passwordNote") }
                  : {})}
                htmlFor={`portal-${name}`}
                key={name}
                label={t(name)}
              >
                <Input
                  aria-describedby={
                    name === "wifiPassword"
                      ? "portal-wifiPassword-hint"
                      : undefined
                  }
                  autoComplete="off"
                  className={fieldClassName}
                  id={`portal-${name}`}
                  maxLength={LIMITS[name]}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      [name]: event.target.value,
                    }))
                  }
                  value={draft[name]}
                />
              </Field>
            ))}
          </div>
          {LONG_FIELDS.map((name) => (
            <Field htmlFor={`portal-${name}`} key={name} label={t(name)}>
              <Textarea
                className={textareaClassName}
                id={`portal-${name}`}
                maxLength={LIMITS[name]}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    [name]: event.target.value,
                  }))
                }
                rows={name === "houseRules" ? 6 : 4}
                value={draft[name]}
              />
            </Field>
          ))}
          <div className="flex flex-wrap items-center gap-4">
            <Button disabled={!dirty || pending} type="submit">
              {pending ? common("saving") : t("save")}
            </Button>
            <p
              aria-live="polite"
              className="m-0 text-step--1 text-muted-foreground empty:hidden"
            >
              {outcome?.status === "done" && !dirty ? t("saved") : null}
            </p>
          </div>
          <div aria-live="polite" className="empty:hidden">
            <DeskFailure messages={failure} outcome={outcome} />
          </div>
        </form>
      ) : (
        <>
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("readOnly")}
          </p>
          {empty ? (
            <p className="m-0 text-muted-foreground">{t("empty")}</p>
          ) : (
            <dl className="m-0 grid">
              {[...SHORT_FIELDS, ...LONG_FIELDS].map((name) => (
                <div
                  className="grid gap-1 border-b py-3 sm:grid-cols-[14rem_1fr]"
                  key={name}
                >
                  <dt className="text-muted-foreground">{t(name)}</dt>
                  <dd className="m-0 font-medium whitespace-pre-wrap">
                    {saved[name] === "" ? (
                      <span className="font-normal text-muted-foreground">
                        {t("notSet")}
                      </span>
                    ) : (
                      isolate(saved[name])
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </div>
  );
}

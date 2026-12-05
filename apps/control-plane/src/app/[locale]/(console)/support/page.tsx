import { forbidden, notFound } from "next/navigation";
import type { Metadata } from "next";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Button, Fact, FactList, Field, Input, PageHeader } from "@ranza/ui";
import { first } from "../../../../lib/search-params";
import { catalogue } from "../../../../server/catalogue";
import { loadSupportedUser } from "../../../../server/operator-reads";
import { mayDoAction } from "../../../../server/permissions";
import { requireOperator } from "../../../../server/viewer";
import { MfaResetDialog } from "./mfa-reset-dialog";
import { UserStatusDialog } from "./user-status-dialog";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("supportTitle") };
}

/**
 * Support: find one person by their exact address and, when they are locked out
 * of their own account, take their second factor off it.
 *
 * Reaching this page at all is the role's: a role that cannot reset anything
 * gets the 403 screen, not a lookup box that answers and then refuses. The
 * lookup is an exact address on purpose — an operator who could search by name
 * or by half an address could trawl for people, and the support case that
 * matters always begins with the person saying who they are. The answer is the
 * facts support needs to decide, and not the person's data.
 *
 * What the reset may be done to is decided here so the button is absent where
 * the database would refuse it, and said in a sentence where the reason is worth
 * knowing: an operator, which only a platform administrator may reset, and the
 * operator's own account, which nobody resets for themselves.
 *
 * A platform administrator may also suspend or reactivate the person
 * (OA-S1-24). That control stands on its own, beside the second-factor one and
 * not instead of it, because whether a factor can be reset says nothing about
 * whether the account should be open. It is absent for the administrator's own
 * account and for an archived one, which the database refuses, and says why.
 */
export default async function SupportPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireOperator(locale);
  if (!mayDoAction(viewer.operator.role, "resetMfa")) {
    forbidden();
  }

  const email = first((await searchParams).email)?.trim();
  const person = email ? await loadSupportedUser(viewer, email) : null;
  const role = viewer.operator.role;
  const maySetStatus = mayDoAction(role, "setUserStatus");
  const personStatus =
    person?.status === "active" || person?.status === "suspended"
      ? person.status
      : null;

  const statusNote =
    person && maySetStatus
      ? person.userId === viewer.userId
        ? t("suspendSelfNote")
        : personStatus === null
          ? t("suspendArchivedNote")
          : null
      : null;

  const note = person
    ? person.userId === viewer.userId
      ? t("resetSelfNote")
      : person.isOperator && role !== "platform_admin"
        ? t("resetOperatorNote")
        : !person.hasLogin
          ? t("resetNoLogin")
          : !person.twoFactorEnabled
            ? t("resetNoFactor")
            : null
    : null;

  return (
    <div className="grid gap-8 pt-6">
      <PageHeader>
        <p className="max-w-prose text-muted-foreground">
          {t("supportSummary")}
        </p>
      </PageHeader>

      <form
        action={localizeHref(locale, "support")}
        className="grid max-w-md gap-3"
        role="search"
      >
        <Field hint={t("lookupHint")} htmlFor="email" label={t("lookupLabel")}>
          <Input
            aria-describedby="email-hint"
            autoComplete="off"
            defaultValue={email}
            dir="ltr"
            id="email"
            name="email"
            required
            type="email"
          />
        </Field>
        <Button className="justify-self-start" type="submit">
          {t("lookup")}
        </Button>
      </form>

      {email && !person ? (
        <p className="text-muted-foreground" role="status">
          {t("lookupNone")}
        </p>
      ) : null}

      {person ? (
        <section aria-labelledby="person" className="grid gap-5">
          <h2 className="sr-only" id="person">
            {person.email}
          </h2>
          <FactList className="pt-0">
            <Fact label={t("personEmail")}>
              <span dir="ltr">{person.email}</span>
            </Fact>
            <Fact label={t("personStatus")}>
              {person.status === "active"
                ? t("personActive")
                : person.status === "suspended"
                  ? t("personSuspended")
                  : t("personArchived")}
            </Fact>
            <Fact label={t("personLogin")}>
              {person.hasLogin ? t("yes") : t("no")}
            </Fact>
            <Fact label={t("personSecondFactor")}>
              {person.twoFactorEnabled ? t("on") : t("off")}
            </Fact>
            <Fact label={t("personOperator")}>
              {person.isOperator ? t("yes") : t("no")}
            </Fact>
          </FactList>

          {note ? (
            <p
              className="max-w-prose text-sm text-muted-foreground"
              role="note"
            >
              {note}
            </p>
          ) : (
            <MfaResetDialog
              email={person.email}
              reasonMax={catalogue.reasonMax}
              reasonMin={catalogue.reasonMin}
              userId={person.userId}
            />
          )}

          {maySetStatus ? (
            statusNote ? (
              <p
                className="max-w-prose text-sm text-muted-foreground"
                role="note"
              >
                {statusNote}
              </p>
            ) : personStatus ? (
              <UserStatusDialog
                email={person.email}
                reasonMax={catalogue.reasonMax}
                reasonMin={catalogue.reasonMin}
                status={personStatus}
                userId={person.userId}
              />
            ) : null
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

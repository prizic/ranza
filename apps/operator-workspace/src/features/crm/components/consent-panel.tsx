import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { formatDate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@ranza/ui";
import type { GuestConsent } from "../../../server/crm";
import { crmHref } from "../query";
import { ConsentDialog } from "./consent-dialog";
import { InteractionDialog } from "./interaction-dialog";

/**
 * What each Guest has agreed to be written to about, and the whole record that
 * got them there.
 *
 * It is a log and never a flag: every grant and every withdrawal is a row with
 * its source and its time, the latest row is the answer, and nobody — not the
 * owner of the database — can edit or remove one. A Guest the profile still
 * marks as agreeing but the log never recorded is not agreed to, and the page
 * says so rather than trusting the old flag.
 */
export async function ConsentPanel({
  consent,
  guestId,
  guestName,
  locale,
  matches,
  mayManage,
  propertyId,
  query,
  route,
}: {
  consent: GuestConsent | null;
  guestId: string | undefined;
  guestName: string | null;
  locale: SupportedLocale;
  matches: readonly {
    guestId: string;
    fullName: string;
    anonymized: boolean;
  }[];
  mayManage: boolean;
  propertyId: string;
  query: string;
  route: string;
}) {
  const t = await getTranslations("crm");

  return (
    <section aria-labelledby="crm-consent" className="mt-10">
      <h2 className="text-step-1 font-semibold" id="crm-consent">
        {t("consent.heading")}
      </h2>
      <p className="text-sm text-muted-foreground">{t("consent.subheading")}</p>

      <form
        action={route}
        className="mt-3 flex flex-wrap items-end gap-2"
        method="get"
      >
        <input name="property" type="hidden" value={propertyId} />
        <input name="tab" type="hidden" value="consent" />
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground">{t("consent.find")}</span>
          <Input
            className="w-72"
            defaultValue={query}
            maxLength={120}
            name="q"
            placeholder={t("consent.findPlaceholder")}
            type="search"
          />
        </label>
        <Button size="sm" type="submit" variant="outline">
          {t("search")}
        </Button>
      </form>

      {query !== "" && !guestId ? (
        matches.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">
            {t("consent.findNone")}
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {matches.map((match) => (
              <li className="py-2" key={match.guestId}>
                <Link
                  className="underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  href={crmHref(route, propertyId, {
                    tab: "consent",
                    guest: match.guestId,
                  })}
                  prefetch={false}
                >
                  {match.fullName}
                </Link>
              </li>
            ))}
          </ul>
        )
      ) : null}

      {guestId && consent ? (
        <div className="mt-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-step-0 font-semibold">
                {guestName ?? t("consent.guestHidden")}
              </h3>
              <Link
                className="text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                href={`/${locale}/guests/${guestId}?property=${propertyId}`}
                prefetch={false}
              >
                {t("consent.openGuest")}
              </Link>
            </div>
            {mayManage ? (
              <div className="flex flex-wrap gap-2">
                <ConsentDialog granted guestId={guestId} locale={locale} />
                <ConsentDialog
                  granted={false}
                  guestId={guestId}
                  locale={locale}
                />
                <InteractionDialog guestId={guestId} locale={locale} />
              </div>
            ) : null}
          </div>

          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            {consent.states.map((state) => (
              <div key={state.channel}>
                <dt className="text-sm text-muted-foreground">
                  {t(`consent.channels.${state.channel}`)}
                </dt>
                <dd>
                  <span className="font-medium">
                    {state.recordedAt === null
                      ? t("consent.never")
                      : state.granted
                        ? t("consent.agreed")
                        : t("consent.withdrawn")}
                  </span>
                  {state.recordedAt ? (
                    <span className="text-sm text-muted-foreground">
                      {" "}
                      ·{" "}
                      {formatDate(new Date(state.recordedAt), locale, {
                        dateStyle: "medium",
                      })}
                    </span>
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>

          {consent.history.length === 0 ? (
            <div className="mt-4">
              <EmptyState
                description={t("consent.historyEmptyDescription")}
                title={t("consent.historyEmptyTitle")}
              />
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("consent.columns.when")}</TableHead>
                    <TableHead>{t("consent.channel")}</TableHead>
                    <TableHead>{t("consent.columns.answer")}</TableHead>
                    <TableHead>{t("consent.source")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {consent.history.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        {formatDate(new Date(row.recordedAt), locale, {
                          dateStyle: "medium",
                          timeStyle: "short",
                        })}
                      </TableCell>
                      <TableCell>
                        {t(`consent.channels.${row.channel}`)}
                      </TableCell>
                      <TableCell>
                        {row.granted
                          ? t("consent.agreed")
                          : t("consent.withdrawn")}
                      </TableCell>
                      <TableCell>{row.source}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}

          {consent.interactions.length > 0 ? (
            <>
              <h3 className="mt-6 text-step-0 font-semibold">
                {t("interaction.heading")}
              </h3>
              <ul className="mt-2 divide-y divide-border">
                {consent.interactions.map((interaction) => (
                  <li className="py-2" key={interaction.id}>
                    <p className="text-sm text-muted-foreground">
                      {t(`interaction.kinds.${interaction.kind}`)} ·{" "}
                      {formatDate(new Date(interaction.occurredAt), locale, {
                        dateStyle: "medium",
                      })}
                    </p>
                    <p className="whitespace-pre-wrap">{interaction.summary}</p>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

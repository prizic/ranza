import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import {
  calendarDay,
  isSupportedLocale,
  type SupportedLocale,
} from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@ranza/ui";
import { formatDay } from "../../../../lib/format";
import type { FaultStanding } from "../../../../messages";
import {
  limits,
  readFaults,
  readServiceRequests,
  serviceCategories,
} from "../../../../server/self-service";
import { leadStay, requireViewer } from "../../../../server/viewer";
import { FaultForm } from "./fault-form";
import { ServiceForm } from "./service-form";

/**
 * What a Resident asks of the house and tells it is broken, and how each stands.
 *
 * Two forms, one list under each, and only the ones the Stay's Property offers
 * (`offers.services`, `offers.faults`): a Property without maintenance has no
 * fault form here, and one with neither has no page. The Stay quick actions link
 * straight to a form's heading, so asking is one tap from the Stay.
 *
 * A request lists what the Resident wrote and where it stands in plain words.
 * What a technician wrote, who is assigned and what it cost are never returned
 * to this page (PS-S1-36), so there is nothing here to hide.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("pages.requests") };
}

function Section({
  children,
  heading,
  id,
  intro,
}: {
  children: ReactNode;
  heading: string;
  id: string;
  intro: string;
}) {
  return (
    <section aria-labelledby={`${id}-heading`} className="scroll-mt-6" id={id}>
      <h2 className="text-step-2 font-light" id={`${id}-heading`}>
        {heading}
      </h2>
      <p className="mt-1 mb-6 max-w-prose text-muted-foreground">{intro}</p>
      {children}
    </section>
  );
}

function RequestList({
  empty,
  heading,
  rows,
}: {
  empty: { description: string; title: string };
  heading: string;
  rows: readonly {
    id: string;
    meta: string;
    number: string;
    quiet: boolean;
    status: string;
    title: string;
    details: string | null;
  }[];
}) {
  return (
    <div className="mt-12">
      <h3 className="text-step-1 font-normal">{heading}</h3>
      {rows.length === 0 ? (
        <EmptyState
          className="mt-4"
          description={empty.description}
          title={empty.title}
        />
      ) : (
        <ol className="m-0 mt-2 list-none border-t border-border p-0">
          {rows.map((row) => (
            <li className="border-b border-border py-4" key={row.id}>
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-step-0 font-medium">{row.title}</p>
                <p className="shrink-0 text-step--1 text-muted-foreground tabular-nums">
                  {row.number}
                </p>
              </div>
              {row.details ? (
                <p className="mt-1 line-clamp-3 text-muted-foreground whitespace-pre-line">
                  {row.details}
                </p>
              ) : null}
              <p className="mt-2 text-step--1 text-muted-foreground">
                <span
                  className={row.quiet ? "" : "font-medium text-foreground"}
                >
                  {row.status}
                </span>
                {" · "}
                {row.meta}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** A moment in the Property's own day, as the date it fell on. */
function dateOf(instant: string, timezone: string, locale: SupportedLocale) {
  return formatDay(calendarDay(timezone, new Date(instant)), locale);
}

const FAULT_STANDINGS: ReadonlySet<string> = new Set<FaultStanding>([
  "new",
  "in_progress",
  "waiting_for_parts",
  "done",
  "cancelled",
]);

/** A status the Portal has no word for yet reads as "being looked at", never as the raw value. */
function faultStanding(status: string): FaultStanding {
  return FAULT_STANDINGS.has(status) ? (status as FaultStanding) : "other";
}

export default async function RequestsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);

  const t = await getTranslations();
  const viewer = await requireViewer(locale);
  const stay = await leadStay();
  if (!stay || (!stay.offers.services && !stay.offers.faults)) notFound();

  const [services, faults] = await Promise.all([
    stay.offers.services ? readServiceRequests(viewer, stay.stayId) : [],
    stay.offers.faults ? readFaults(viewer, stay.stayId) : [],
  ]);
  const when = (instant: string) => dateOf(instant, stay.timezone, locale);

  return (
    <div className="grid gap-16 pb-6 lg:grid-cols-2 lg:gap-12">
      {stay.offers.services ? (
        <Section
          heading={t("requests.services.heading")}
          id="services"
          intro={t("requests.services.intro")}
        >
          <ServiceForm
            categories={serviceCategories}
            detailsMax={limits.details.max}
            locale={locale}
            stayId={stay.stayId}
            titleMax={limits.title.max}
            titleMin={limits.title.min}
          />
          <RequestList
            empty={{
              title: t("requests.services.empty.title"),
              description: t("requests.services.empty.description"),
            }}
            heading={t("requests.services.listHeading")}
            rows={services.map((request) => ({
              id: request.requestId,
              title: request.title,
              details: request.details,
              number: t("requests.number", { number: request.number }),
              status: t(`requests.services.status.${request.status}`),
              quiet:
                request.status === "resolved" || request.status === "cancelled",
              meta: [
                t(`requests.services.category.${request.category}`),
                request.resolvedAt
                  ? t("requests.finishedOn", { date: when(request.resolvedAt) })
                  : t("requests.sentOn", { date: when(request.reportedAt) }),
              ].join(" · "),
            }))}
          />
        </Section>
      ) : null}

      {stay.offers.faults ? (
        <Section
          heading={t("requests.faults.heading")}
          id="faults"
          intro={t("requests.faults.intro")}
        >
          <FaultForm
            detailsMax={limits.details.max}
            locale={locale}
            placeMax={limits.place.max}
            stayId={stay.stayId}
            titleMax={limits.title.max}
            titleMin={limits.title.min}
          />
          <RequestList
            empty={{
              title: t("requests.faults.empty.title"),
              description: t("requests.faults.empty.description"),
            }}
            heading={t("requests.faults.listHeading")}
            rows={faults.map((fault) => {
              const status = faultStanding(fault.status);
              return {
                id: fault.requestId,
                title: fault.title,
                details: fault.details,
                number: t("requests.number", { number: fault.number }),
                status: t(`requests.faults.status.${status}`),
                quiet: status === "done" || status === "cancelled",
                meta: t(
                  fault.statusChangedAt === fault.reportedAt
                    ? "requests.sentOn"
                    : "requests.updatedOn",
                  { date: when(fault.statusChangedAt) },
                ),
              };
            })}
          />
        </Section>
      ) : null}
    </div>
  );
}

import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { calendarDay, isSupportedLocale } from "@ranza/i18n";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { EmptyState } from "@ranza/ui";
import { addDays, formatDay, nightsBetween } from "../../../../lib/format";
import { limits, readLeaveRequests } from "../../../../server/self-service";
import { leadStay, requireViewer } from "../../../../server/viewer";
import { LeaveForm } from "./leave-form";
import { WithdrawButton } from "./withdraw-button";

/**
 * Nights away, asked for and answered (PS-S2-*).
 *
 * Only where the Property keeps attendance and the Stay is a Resident's:
 * `offers.leave` says both, and a page that is not offered is not found rather
 * than refused, the way every page here treats what a Resident may not reach.
 * The front desk answers; the answer and what the desk wrote with it come back
 * to this list, and a request still waiting can be withdrawn.
 *
 * The reason is the Resident's and the desk's alone: nothing here, and nothing
 * the Portal sends a guardian, carries it beyond that.
 */

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) return {};
  const t = await getTranslations({ locale });
  return { title: t("pages.leave") };
}

export default async function LeavePage({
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
  if (!stay || stay.stayType !== "resident" || !stay.offers.leave) notFound();
  const requests = await readLeaveRequests(viewer, stay.stayId);

  const today = calendarDay(stay.timezone);
  const earliest = today > stay.startsOn ? today : stay.startsOn;
  // The night before departure is the last night of the Stay; a Stay with no
  // end has no last night.
  const lastNight = stay.endsOn === null ? null : addDays(stay.endsOn, -1);
  const nightsOf = (from: string, to: string) =>
    from === to
      ? t("leave.oneNight", { date: formatDay(from, locale) })
      : t("leave.range", {
          from: formatDay(from, locale),
          to: formatDay(to, locale),
        });
  const answered = (instant: string) =>
    formatDay(calendarDay(stay.timezone, new Date(instant)), locale);

  return (
    <div className="grid gap-12 pb-6 lg:grid-cols-2 lg:gap-12">
      <section aria-labelledby="leave-form-heading">
        <h2 className="sr-only" id="leave-form-heading">
          {t("pages.leave")}
        </h2>
        <p className="mb-6 max-w-prose text-muted-foreground">
          {t("leave.intro")}
        </p>
        <LeaveForm
          earliest={earliest}
          lastNight={lastNight}
          locale={locale}
          reasonMax={limits.reason.max}
          reasonMin={limits.reason.min}
          stayId={stay.stayId}
        />
      </section>

      <section aria-labelledby="leave-list-heading">
        <h2 className="text-step-1 font-normal" id="leave-list-heading">
          {t("leave.listHeading")}
        </h2>
        {requests.length === 0 ? (
          <EmptyState
            className="mt-4"
            description={t("leave.empty.description")}
            title={t("leave.empty.title")}
          />
        ) : (
          <ol className="m-0 mt-2 list-none border-t border-border p-0">
            {requests.map((request) => (
              <li
                className="grid gap-2 border-b border-border py-4"
                key={request.requestId}
              >
                <p className="text-step-0 font-medium">
                  {nightsOf(request.fromNight, request.toNight)}
                  <span className="ms-2 font-normal text-muted-foreground">
                    {t("leave.nights", {
                      count: nightsBetween(request.fromNight, request.toNight),
                    })}
                  </span>
                </p>
                <p className="text-muted-foreground whitespace-pre-line">
                  {request.reason}
                </p>
                <p className="text-step--1 text-muted-foreground">
                  <span
                    className={
                      request.status === "requested" ||
                      request.status === "approved"
                        ? "font-medium text-foreground"
                        : ""
                    }
                  >
                    {t(`leave.status.${request.status}`)}
                  </span>
                  {" · "}
                  {request.decidedAt
                    ? t("leave.answeredOn", {
                        date: answered(request.decidedAt),
                      })
                    : t("leave.askedOn", {
                        date: answered(request.requestedAt),
                      })}
                </p>
                {request.decisionNote ? (
                  <p className="text-step-0 whitespace-pre-line">
                    {t("leave.deskNote", { note: request.decisionNote })}
                  </p>
                ) : null}
                {request.status === "requested" ? (
                  <div>
                    <WithdrawButton
                      locale={locale}
                      requestId={request.requestId}
                      stayId={stay.stayId}
                    />
                  </div>
                ) : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

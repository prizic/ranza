"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { TriangleAlert } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReservationRow } from "@ranza/reservations";
import {
  DataTable,
  EmptyState,
  Tabs,
  TabsList,
  TabsTrigger,
  toAsciiDigits,
} from "@ranza/ui";
import { formatDate, formatNumber, type SupportedLocale } from "@ranza/i18n";
import { useTableLabels } from "../../../lib/table-labels";
import { ChangeBookingDialog } from "./change-booking-dialog";
import { ReleaseLapsedQuotes } from "./confirm-quote-action";
import { ReservationDetailSheet } from "./reservation-detail-sheet";
import { useReservationColumns } from "./columns";
import {
  attentionRank,
  daysBetween,
  didNotArrive,
  inTab,
  RESERVATION_TABS,
  type ReservationTab,
} from "../reservation-tabs";
import type { FrontDeskReach } from "../reach";
import { unitLabel } from "../unit-label";

/** `2026-10-11` as `11.10.2026`, `11/10/2026`, `11.10` and `11/10`. */
function typedDates(iso: string): string[] {
  const [year, month, day] = iso.split("-");
  return [
    `${day}.${month}.${year}`,
    `${day}/${month}/${year}`,
    `${day}.${month}`,
    `${day}/${month}`,
  ];
}

/**
 * A telephone's digits as a desk may type them: with the country code, without
 * it, and with the leading zero a Turkish number is dialled with — so `+90 532`
 * typed as `90532`, `0532` or `532` all find it. The search reads what was typed
 * by its digits too, so spaces, a plus sign and brackets do not hide a number.
 */
function phoneForms(digits: string): string {
  if (digits === "") return "";
  const national = digits.startsWith("90") ? digits.slice(2) : digits;
  const bare = national.replace(/^0+/, "");
  return [...new Set([digits, national, bare, `0${bare}`, `90${bare}`])].join(
    " ",
  );
}

/** The row an action has just made or changed, so the desk can see it. */
const JUST_CHANGED = "bg-primary/5 ring-1 ring-primary/30";

function tabOf(value: string | null): ReservationTab {
  return RESERVATION_TABS.find((name) => name === value) ?? "all";
}

/**
 * The Property's current and upcoming Reservations.
 *
 * Presentational: it receives the list from the route, which got it through the
 * server funnel. Nothing here reaches the database, which ADR 0007 enforces for
 * every path under `src/` that is not `src/server/`.
 *
 * It does not poll. Arrivals does, because a front desk watches it for a whole
 * shift while other people change what it shows (ADR 0019); a booking list is
 * read when somebody comes to make a booking, and the write that changes it is
 * the reader's own.
 */
export function ReservationsTable({
  changing,
  locale,
  mayReadHistory,
  opening,
  propertyId,
  reach,
  reservations,
  timeZone,
  today,
}: {
  /**
   * A booking to open in Change booking on arrival, from `?change=` — where a
   * maintenance warning sends the desk to move a booking off a room going out
   * of order (AB-S1-17). Ignored unless it is on this list and changeable.
   */
  changing: string | null;
  locale: SupportedLocale;
  /** Whether the viewer may open the Audit log at this Property (AUDIT-03). */
  mayReadHistory: boolean;
  /**
   * A booking to open in its detail sheet on arrival, from `?open=` — where a
   * line elsewhere that names a booking links to it (CLOSE-05). Ignored unless
   * it is on this list.
   */
  opening: string | null;
  /** The pages the viewer can open from a booking: the Folio and the room map. */
  reach: FrontDeskReach;
  reservations: readonly ReservationRow[];
  /** The Property the rows belong to, which links out of them name. */
  propertyId: string;
  /** The Property's own clock, which a booking's history is told in. */
  timeZone: string;
  /**
   * The Property's business date, `YYYY-MM-DD`. Without one the date-based
   * tabs cannot say who is arriving, so only All is offered.
   */
  today: string | null;
}) {
  const t = useTranslations();
  const tGuests = useTranslations("guests");
  const labels = useTableLabels();
  const columns = useReservationColumns(locale, propertyId, reach, today);
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  // The tab lives in the address as well (`?tab=`), which is what a saved view
  // stores and applies (ADR 0081). The address is followed when it changes
  // under the list, and followed by the list when somebody picks a tab or an
  // action puts the list back on All, so what is saved is what is on screen.
  const urlTab = tabOf(search.get("tab"));
  const [seenUrlTab, setSeenUrlTab] = useState(urlTab);
  const [tab, setTab] = useState<ReservationTab>(urlTab);
  if (seenUrlTab !== urlTab) {
    setSeenUrlTab(urlTab);
    setTab(urlTab);
  }
  useEffect(() => {
    if (typeof window === "undefined") return;
    const current = new URLSearchParams(window.location.search);
    if (tabOf(current.get("tab")) === tab) return;
    if (tab === "all") current.delete("tab");
    else current.set("tab", tab);
    const query = current.toString();
    const target = query ? `${pathname}?${query}` : pathname;
    // Update the address synchronously via Next.js's patched History API
    // rather than `router.replace`, avoiding an async RSC navigation race that
    // reverts fast tab clicks while still notifying `useSearchParams()`.
    window.history.replaceState(null, "", target);
  }, [pathname, tab]);
  // One group's rooms, from the select above the list; empty is every booking.
  const [groupId, setGroupId] = useState("");
  // The id, not the row: an action in the sheet changes the booking, and the
  // sheet must read the list's current row, as one opened from a link does.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [openingDismissed, setOpeningDismissed] = useState(false);
  // The list is the only proof a booking or a check-in worked, and a tab can
  // narrow it to somewhere the result is not. So when a row appears or changes
  // status after an action, the list goes back to All and points at that row.
  // Derived while rendering rather than in an effect, so the row is never
  // painted missing first.
  const [previous, setPrevious] = useState(reservations);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  if (previous !== reservations) {
    setPrevious(reservations);
    const before = new Map(
      previous.map((row) => [row.reservationId, row.status]),
    );
    const changed = reservations.find(
      (row) => before.get(row.reservationId) !== row.status,
    );
    if (changed) {
      setTab("all");
      setHighlighted(changed.reservationId);
    }
  }
  // The counts are over everything on the list, not what a search has left, so
  // a tab's number does not move as somebody types.
  const counts = useMemo(
    () =>
      Object.fromEntries(
        RESERVATION_TABS.map((name) => [
          name,
          today
            ? reservations.filter((row) => inTab(row, name, today)).length
            : reservations.length,
        ]),
      ) as Record<ReservationTab, number>,
    [reservations, today],
  );
  const rows = useMemo(
    () =>
      reservations
        .filter((row) => (today ? inTab(row, tab, today) : true))
        .filter((row) => groupId === "" || row.group?.groupId === groupId)
        // Stable, so inside a rank the list stays in the order it came in.
        .sort((a, b) =>
          today ? attentionRank(a, today) - attentionRank(b, today) : 0,
        )
        .map((row) => {
          const formatDay = (iso: string) =>
            formatDate(new Date(`${iso}T00:00:00Z`), locale, {
              month: "short",
              day: "numeric",
              year: "numeric",
              timeZone: "UTC",
            });
          // The forms a desk types a date in: the ISO one, the language's own,
          // and day.month.year and day/month as a Turkish desk writes them.
          const dateSearch = [row.startsOn, row.endsOn ?? ""]
            .filter(Boolean)
            .flatMap((iso) => [iso, formatDay(iso), ...typedDates(iso)])
            .join(" ");
          const digits = toAsciiDigits(row.guestPhone ?? "").replace(/\D/g, "");

          const attentionLabel =
            row.overdueDays > 0
              ? t("overdueDays", { count: row.overdueDays })
              : today && didNotArrive(row, today)
                ? t("didNotArriveDays", {
                    count: daysBetween(row.startsOn, today),
                  })
                : "";

          return {
            ...row,
            attentionLabel,
            groupLabel: row.group ? `${row.group.code} ${row.group.name}` : "",
            guestPhoneDigits: phoneForms(digits),
            unitTypeLabel: t(`unitType.${row.unitType}`),
            statusLabel: t(`reservationStatus.${row.status}`),
            dateSearch,
          };
        }),
    [groupId, locale, reservations, t, tab, today],
  );
  const groups = useMemo(() => {
    const byId = new Map<string, { code: string; name: string }>();
    for (const row of reservations) {
      if (row.group) byId.set(row.group.groupId, row.group);
    }
    return [...byId.entries()].sort(([, a], [, b]) =>
      a.code.localeCompare(b.code),
    );
  }, [reservations]);
  const hasLapsedQuote = reservations.some((row) => row.holdLapsed);
  const linked = reservations.find(
    (row) => row.reservationId === changing && row.mayAmend,
  );
  // A link the product built can name a booking the list does not hold: one
  // that has ended, or that can no longer be changed. Decided on arrival and
  // kept, so an action in the sheet that moves its row off the list does not
  // read as a broken link afterwards (audit 2026-11-07, A-03).
  const [unmatched] = useState(() => ({
    opening:
      Boolean(opening) &&
      !reservations.some((row) => row.reservationId === opening),
    changing:
      Boolean(changing) &&
      !reservations.some(
        (row) => row.reservationId === changing && row.mayAmend,
      ),
  }));

  const linkedSheet = openingDismissed
    ? undefined
    : reservations.find((row) => row.reservationId === opening);
  const sheetRow =
    reservations.find((row) => row.reservationId === selectedId) ?? linkedSheet;

  // Closing it drops the parameter, so a refresh does not open it again.
  // Stable, because the dialog closes itself from an effect that lists it.
  const linkedOpenChange = useCallback(
    (open: boolean) => {
      if (open) return;
      const next = new URLSearchParams(search);
      next.delete("change");
      router.replace(`${pathname}?${next}`, { scroll: false });
    },
    [pathname, router, search],
  );

  return (
    <div className="mt-4">
      {unmatched.opening || unmatched.changing ? (
        <ul className="mb-3 grid gap-2" data-testid="booking-link-notice">
          {unmatched.opening ? (
            <LinkNotice>{t("bookingNotOnList")}</LinkNotice>
          ) : null}
          {unmatched.changing ? (
            <LinkNotice>{t("bookingNoLongerChangeable")}</LinkNotice>
          ) : null}
        </ul>
      ) : null}
      {groups.length > 0 || hasLapsedQuote ? (
        <div className="mb-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          {groups.length > 0 ? (
            <label className="flex items-center gap-2 text-step--1">
              <span className="font-medium">
                {tGuests("booking.group.filter")}
              </span>
              <select
                className="h-9 rounded-md border bg-background px-2"
                onChange={(event) => setGroupId(event.target.value)}
                value={groupId}
              >
                <option value="">{tGuests("booking.group.filterAll")}</option>
                {groups.map(([id, group]) => (
                  <option key={id} value={id}>
                    {group.code} · {group.name}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {hasLapsedQuote ? (
            <ReleaseLapsedQuotes locale={locale} propertyId={propertyId} />
          ) : null}
        </div>
      ) : null}
      {today && reservations.length > 0 ? (
        <Tabs
          className="mb-3"
          onValueChange={(value) => {
            setTab(value as ReservationTab);
            setHighlighted(null);
          }}
          value={tab}
        >
          <TabsList
            aria-label={t("reservationsViews")}
            className="max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto"
          >
            {RESERVATION_TABS.map((name) => (
              <TabsTrigger key={name} value={name}>
                {t(`reservationsTab.${name}`)}{" "}
                <span
                  className={
                    name === "overdue" && counts[name] > 0
                      ? "tabular-nums font-semibold text-destructive"
                      : "tabular-nums text-muted-foreground"
                  }
                >
                  {formatNumber(counts[name], locale)}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      ) : null}
      <DataTable
        caption={t("reservations")}
        columns={columns}
        data={rows}
        empty={
          tab === "all" ? (
            <EmptyState
              description={t("noReservationsDescription")}
              title={t("noReservationsTitle")}
            />
          ) : (
            <EmptyState
              description={t("reservationsTabEmptyHint")}
              title={t(`reservationsTabEmpty.${tab}`)}
            />
          )
        }
        labels={{ ...labels, searchBy: () => t("searchReservations") }}
        getRowId={(row) => row.reservationId}
        onRowClick={(row) => setSelectedId(row.reservationId)}
        rowClassName={(row) =>
          row.reservationId === highlighted ? JUST_CHANGED : undefined
        }
        searchColumns={[
          "guestName",
          "guestEmail",
          "guestPhone",
          "guestPhoneDigits",
          "unitName",
          "roomName",
          "unitTypeLabel",
          "reference",
          "statusLabel",
          "attentionLabel",
          "dateSearch",
          "groupLabel",
        ]}
      />
      <ReservationDetailSheet
        locale={locale}
        mayReadHistory={mayReadHistory}
        reach={reach}
        onOpenChange={(open) => {
          if (open) return;
          setSelectedId(null);
          if (linkedSheet) {
            setOpeningDismissed(true);
            const next = new URLSearchParams(search);
            next.delete("open");
            router.replace(`${pathname}?${next}`, { scroll: false });
          }
        }}
        open={sheetRow !== undefined}
        propertyId={propertyId}
        reservation={sheetRow ? { ...sheetRow, guestPhoneDigits: "" } : null}
        timeZone={timeZone}
        today={today}
      />
      {linked ? (
        <ChangeBookingDialog
          booking={{
            reservationId: linked.reservationId,
            reference: linked.reference,
            guestName: linked.guestName,
            unitLabel: unitLabel(linked.roomName, linked.unitName),
            unitId: linked.unitId,
            startsOn: linked.startsOn,
            endsOn: linked.endsOn,
            expectedArrival: linked.expectedArrival,
          }}
          key={linked.reservationId}
          locale={locale}
          onOpenChange={linkedOpenChange}
          open
        />
      ) : null}
    </div>
  );
}

function LinkNotice({ children }: { children: string }) {
  return (
    <li
      className="flex items-start gap-2 rounded-2xl bg-warning-soft px-4 py-3 text-sm text-foreground"
      role="status"
    >
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {children}
    </li>
  );
}

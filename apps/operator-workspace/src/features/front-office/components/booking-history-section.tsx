"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { DialogSection } from "@ranza/ui";
import {
  formatDate,
  formatMoney,
  formatTime,
  type SupportedLocale,
} from "@ranza/i18n";
import type { BookingHistoryRow } from "../../../server/booking-history";
import { historyKindOf } from "../booking-history";

type Read =
  | { kind: "loading" }
  | { kind: "ready"; history: readonly BookingHistoryRow[] }
  | { kind: "failed" };

const MOVE_REASONS = new Set(["fault", "upgrade", "guest_request", "other"]);

/**
 * What has been done to a booking, on the booking (AB-DEF-06): its revisions,
 * moves and reinstatement, and the later changes of status of its Stay
 * (check-out, an undone check-out or check-in, cancellation), with who did
 * each and when. Checking in is not among them: it creates the Stay already in
 * house and leaves no status-history row.
 *
 * Read when the booking is opened, like the plan and the particulars beside it,
 * so the Reservations list never carries it. The audit log holds the same
 * changes with their reasons for those who may open it; this is the part a desk
 * wants without leaving the booking. Nothing is drawn for a booking nobody has
 * changed, and a read that failed says so rather than looking like an empty one.
 */
export function BookingHistorySection({
  locale,
  propertyId,
  reservationId,
  timeZone,
}: {
  locale: SupportedLocale;
  propertyId: string;
  reservationId: string;
  /** The Property's own clock, which each change is told in. */
  timeZone: string;
}) {
  const t = useTranslations("bookingHistory");
  const top = useTranslations();
  const [read, setRead] = useState<Read>({ kind: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    setRead({ kind: "loading" });
    const query = new URLSearchParams({
      reservation: reservationId,
      property: propertyId,
    });
    void (async () => {
      try {
        const response = await fetch(
          `/api/front-office/booking-history?${query.toString()}`,
          { signal: controller.signal, cache: "no-store" },
        );
        if (!response.ok) {
          throw Object.assign(new Error("booking history could not be read"), {
            status: response.status,
          });
        }
        const body = (await response.json()) as {
          history?: readonly BookingHistoryRow[];
        };
        setRead({ kind: "ready", history: body.history ?? [] });
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        console.error("booking_history.read_failed", { reservationId, error });
        setRead({ kind: "failed" });
      }
    })();
    return () => controller.abort();
  }, [propertyId, reservationId]);

  if (read.kind === "loading") return null;
  if (read.kind === "failed") {
    return (
      <DialogSection title={t("title")}>
        <p className="m-0 text-sm text-muted-foreground" role="status">
          {t("readFailed")}
        </p>
      </DialogSection>
    );
  }
  if (read.history.length === 0) return null;

  const day = (iso: string | null) =>
    iso === null
      ? t("open")
      : formatDate(new Date(`${iso}T00:00:00Z`), locale, {
          timeZone: "UTC",
          month: "short",
        });
  const money = (minor: number | null, currency: string | null) =>
    minor === null || currency === null
      ? t("none")
      : formatMoney(minor, currency, locale);

  /** What the entry changed, one line each, and only what differs. */
  const lines = (entry: BookingHistoryRow): string[] => {
    const out: string[] = [];
    if (entry.fromStartsOn !== entry.toStartsOn) {
      out.push(
        t("arrival", {
          from: day(entry.fromStartsOn),
          to: day(entry.toStartsOn),
        }),
      );
    }
    if (entry.kind !== "stay_status" && entry.fromEndsOn !== entry.toEndsOn) {
      out.push(
        t("departure", {
          from: day(entry.fromEndsOn),
          to: day(entry.toEndsOn),
        }),
      );
    }
    if (
      entry.kind === "stay_status" &&
      entry.fromEndsOn !== entry.toEndsOn &&
      (entry.fromEndsOn !== null || entry.toEndsOn !== null)
    ) {
      out.push(
        t("departure", {
          from: day(entry.fromEndsOn),
          to: day(entry.toEndsOn),
        }),
      );
    }
    if (
      entry.fromUnit !== null &&
      entry.toUnit !== null &&
      entry.fromUnit !== entry.toUnit
    ) {
      out.push(t("room", { from: entry.fromUnit, to: entry.toUnit }));
    }
    if (entry.fromRateMinor !== entry.toRateMinor) {
      out.push(
        t("price", {
          from: money(entry.fromRateMinor, entry.rateCurrency),
          to: money(entry.toRateMinor, entry.rateCurrency),
        }),
      );
    }
    if (entry.fromExpectedArrival !== entry.toExpectedArrival) {
      out.push(
        t("expectedArrival", {
          from: entry.fromExpectedArrival ?? t("none"),
          to: entry.toExpectedArrival ?? t("none"),
        }),
      );
    }
    if (entry.reasonKind !== null && MOVE_REASONS.has(entry.reasonKind)) {
      out.push(
        t("reason", {
          reason: top(
            `moveReason.${entry.reasonKind as "fault" | "upgrade" | "guest_request" | "other"}`,
          ),
        }),
      );
    }
    return out;
  };

  return (
    <DialogSection
      hint={t("count", { count: read.history.length })}
      title={t("title")}
    >
      <ol
        className="m-0 flex list-none flex-col gap-3 p-0"
        data-testid="booking-history"
      >
        {read.history.map((entry) => {
          const at = new Date(entry.at);
          const who = entry.by === null ? t("worker") : (entry.byLabel ?? null);
          return (
            <li className="border-s border-border ps-3" key={entry.id}>
              <p className="m-0 text-sm font-medium">
                {t(`kind.${historyKindOf(entry)}`)}
              </p>
              <p className="m-0 text-xs text-muted-foreground">
                {formatDate(at, locale, { timeZone, month: "short" })}{" "}
                {formatTime(at, locale, timeZone)}
                {who ? (
                  <>
                    {" "}
                    · <bdi>{who}</bdi>
                  </>
                ) : null}
              </p>
              {lines(entry).map((line) => (
                <p className="m-0 text-sm" key={line}>
                  {line}
                </p>
              ))}
              {entry.note ? (
                <p className="m-0 text-sm text-muted-foreground">
                  <bdi>{entry.note}</bdi>
                </p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </DialogSection>
  );
}

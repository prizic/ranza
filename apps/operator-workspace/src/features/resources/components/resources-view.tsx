"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import type { ResourcesScreen } from "../../../server/resources";
import { BookingForm } from "./booking-form";
import { BookingsSection } from "./bookings-section";
import { ResourcesSection } from "./resources-section";

interface ResourcesViewProps {
  aheadDays: number;
  currencyHint: string;
  data: ResourcesScreen;
  locale: SupportedLocale;
  /** Whether the viewer holds resources.book at this Property. */
  mayBook: boolean;
  /** Whether the viewer holds resources.manage at this Property. */
  mayManage: boolean;
  propertyId: string;
  timeZone: string;
  today: string;
}

/**
 * Bookable resources: the form to book one first, because booking is what
 * somebody opens this for, then what is booked, then the resources themselves.
 */
export function ResourcesView({
  aheadDays,
  currencyHint,
  data,
  locale,
  mayBook,
  mayManage,
  propertyId,
  timeZone,
  today,
}: ResourcesViewProps) {
  const t = useTranslations("resources");

  return (
    <div className="flex flex-col gap-8">
      {mayBook || mayManage ? null : (
        <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
      )}
      {mayBook ? (
        <section
          aria-labelledby="resources-book"
          className="scroll-mt-4 space-y-3"
          id="book"
        >
          <div>
            <h2 className="text-step-1 font-semibold" id="resources-book">
              {t("booking.heading")}
            </h2>
            <p className="text-sm text-muted-foreground">
              {t("booking.description")}
            </p>
          </div>
          <BookingForm
            bookings={data.bookings}
            locale={locale}
            propertyId={propertyId}
            resources={data.resources}
            stays={data.stays}
            timeZone={timeZone}
            today={today}
          />
        </section>
      ) : null}
      <BookingsSection
        aheadDays={aheadDays}
        bookings={data.bookings}
        locale={locale}
        mayBook={mayBook}
        propertyId={propertyId}
        timeZone={timeZone}
      />
      <ResourcesSection
        currencyHint={currencyHint}
        locale={locale}
        mayManage={mayManage}
        propertyId={propertyId}
        resources={data.resources}
      />
    </div>
  );
}

"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button, FormError } from "@ranza/ui";
import {
  confirmQuote,
  releaseLapsedQuotes,
  type QuoteOutcome,
} from "../../../server/front-office";

/** What a quote's action says when it did not go through. */
function QuoteMessage({ outcome }: { outcome: QuoteOutcome }) {
  const t = useTranslations("guests.booking.quote.outcomes");
  if (outcome === "idle" || outcome === "done") return null;
  return (
    <FormError className="max-w-48 whitespace-normal">{t(outcome)}</FormError>
  );
}

/**
 * Turning a quote into a booking, from its own row (ADR 0071).
 *
 * One press: confirming is the way the quote becomes real, and the database
 * asks whether the room is still free before it does, so a refusal names what
 * changed instead of failing on a constraint. A form per row, as check-in is,
 * so two rows can fail differently.
 */
export function ConfirmQuoteAction({
  locale,
  reservationId,
}: {
  locale: string;
  reservationId: string;
}) {
  const t = useTranslations("guests.booking.quote");
  const [outcome, act, pending] = useActionState<QuoteOutcome, FormData>(
    confirmQuote,
    "idle",
  );
  return (
    <form action={act} className="grid justify-items-end gap-1">
      <input name="reservation" type="hidden" value={reservationId} />
      <input name="locale" type="hidden" value={locale} />
      <Button disabled={pending} size="sm" type="submit">
        {pending ? t("confirming") : t("confirm")}
      </Button>
      <QuoteMessage outcome={outcome} />
    </form>
  );
}

/**
 * Cancelling the quotes whose day has passed, in one press for the Property.
 * Offered only where one has lapsed, and refused by the database for a role
 * that may not cancel.
 */
export function ReleaseLapsedQuotes({
  locale,
  propertyId,
}: {
  locale: string;
  propertyId: string;
}) {
  const t = useTranslations("guests.booking.quote");
  const [outcome, act, pending] = useActionState<QuoteOutcome, FormData>(
    releaseLapsedQuotes,
    "idle",
  );
  return (
    <form action={act} className="flex flex-wrap items-center gap-3">
      <input name="property" type="hidden" value={propertyId} />
      <input name="locale" type="hidden" value={locale} />
      <Button disabled={pending} size="sm" type="submit" variant="outline">
        {pending ? t("releasing") : t("release")}
      </Button>
      <QuoteMessage outcome={outcome} />
    </form>
  );
}

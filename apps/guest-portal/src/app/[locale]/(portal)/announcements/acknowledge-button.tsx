"use client";

import { useTranslations } from "next-intl";
import { Button, FormError } from "@ranza/ui";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { acknowledgeAnnouncement } from "../../../../server/self-service-actions";

/**
 * "I have read this": one tap, one answer, kept once. A second tap — a double
 * press, or another tab — returns the first answer's moment and changes nothing
 * (PS-S5-05), so the button needs no guard beyond being disabled while it works.
 * When the answer is kept the page is revalidated and this button is replaced by
 * the moment it was given.
 */
export function AcknowledgeButton({
  announcementId,
  locale,
  stayId,
}: {
  announcementId: string;
  locale: string;
  stayId: string;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction(
    "announcement.acknowledged",
  );

  return (
    <div className="grid gap-2">
      <Button
        className="h-12 w-full sm:w-auto sm:min-w-48"
        disabled={pending}
        onClick={() =>
          run(() => acknowledgeAnnouncement(locale, stayId, announcementId))
        }
        type="button"
      >
        {pending ? t("notices.confirming") : t("notices.confirm")}
      </Button>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </div>
  );
}

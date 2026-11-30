"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, FormError } from "@ranza/ui";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { withdrawLeave } from "../../../../server/self-service-actions";

/**
 * Takes back a request nobody has answered. It costs the Resident nothing but
 * the request, so it asks once — "Withdraw this request?" — and does it on the
 * second tap, rather than behind a dialog. A request answered in the meantime is
 * refused as `not_waiting`, and the page says it is already answered.
 */
export function WithdrawButton({
  locale,
  requestId,
  stayId,
}: {
  locale: string;
  requestId: string;
  stayId: string;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("leave_request.withdrawn");
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        className="h-11 px-4 md:h-9"
        onClick={() => setConfirming(true)}
        type="button"
        variant="outline"
      >
        {t("leave.withdraw")}
      </Button>
    );
  }

  return (
    <div className="grid gap-2">
      <p className="text-step--1 font-medium">{t("leave.withdrawQuestion")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-11 px-4 md:h-9"
          disabled={pending}
          onClick={() =>
            run(
              () => withdrawLeave(locale, stayId, requestId),
              () => setConfirming(false),
            )
          }
          type="button"
          variant="destructive"
        >
          {pending ? t("leave.withdrawing") : t("leave.withdrawYes")}
        </Button>
        <Button
          className="h-11 px-4 md:h-9"
          disabled={pending}
          onClick={() => setConfirming(false)}
          type="button"
          variant="ghost"
        >
          {t("leave.withdrawKeep")}
        </Button>
      </div>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </div>
  );
}

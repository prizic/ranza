"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button, FormError } from "@ranza/ui";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { withdrawAddon } from "../../../../server/addons-actions";

/**
 * Takes back an add-on nobody has accepted yet. It costs the Resident nothing,
 * so it asks once and does it on the second tap. One the desk has accepted in
 * the meantime is refused as `order_state`, and the page says it is decided.
 */
export function WithdrawButton({
  locale,
  orderId,
  stayId,
}: {
  locale: string;
  orderId: string;
  stayId: string;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("addon.withdrawn");
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <Button
        className="h-11 px-4 md:h-9"
        onClick={() => setConfirming(true)}
        type="button"
        variant="outline"
      >
        {t("addons.withdraw")}
      </Button>
    );
  }

  return (
    <div className="grid gap-2">
      <p className="text-step--1 font-medium">{t("addons.withdrawQuestion")}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          className="h-11 px-4 md:h-9"
          disabled={pending}
          onClick={() =>
            run(
              () => withdrawAddon(locale, stayId, orderId),
              () => setConfirming(false),
            )
          }
          type="button"
          variant="destructive"
        >
          {pending ? t("addons.withdrawing") : t("addons.withdrawYes")}
        </Button>
        <Button
          className="h-11 px-4 md:h-9"
          disabled={pending}
          onClick={() => setConfirming(false)}
          type="button"
          variant="outline"
        >
          {t("addons.withdrawNo")}
        </Button>
      </div>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </div>
  );
}

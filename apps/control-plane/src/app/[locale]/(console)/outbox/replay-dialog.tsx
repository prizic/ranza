"use client";

import { RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import { replayDeadLetterAction } from "../actions";
import { ReasonDialog } from "../reason-dialog";

/**
 * Puts one dead event back on the queue with its attempts reset. The dialog
 * says to do it only once the cause is fixed: replaying an event whose handler
 * still fails costs six attempts and ends here again.
 */
export function ReplayDialog({
  eventId,
  eventType,
  reasonMax,
  reasonMin,
}: {
  eventId: string;
  eventType: string;
  reasonMax: number;
  reasonMin: number;
}) {
  const t = useTranslations();
  return (
    <ReasonDialog
      description={t("replayBody")}
      done={() => t("replayDone", { event: eventType })}
      reasonMax={reasonMax}
      reasonMin={reasonMin}
      run={(reason) => replayDeadLetterAction({ eventId, reason })}
      submitLabel={t("replay")}
      title={t("replayTitle", { event: eventType })}
      trigger={
        <Button size="sm" variant="outline">
          <RotateCcw aria-hidden="true" />
          {t("replay")}
        </Button>
      }
    />
  );
}

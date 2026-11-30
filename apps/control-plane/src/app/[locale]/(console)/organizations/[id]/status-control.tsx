"use client";

import { useTranslations } from "next-intl";
import { PauseCircle, PlayCircle } from "lucide-react";
import { Button } from "@ranza/ui";
import { setOrganizationStatusAction } from "../../actions";
import { ReasonDialog } from "../../reason-dialog";

/**
 * Suspend or reactivate. Suspending is the strongest thing an operator can do
 * to somebody else's business, so it says what it does in the dialog before it
 * asks for the reason: everyone in the Organization loses their Properties at
 * once, nothing is deleted, and reactivating gives it back.
 */
export function StatusControl({
  name,
  organizationId,
  reasonMax,
  reasonMin,
  status,
}: {
  name: string;
  organizationId: string;
  reasonMax: number;
  reasonMin: number;
  status: "pending" | "active" | "suspended";
}) {
  const t = useTranslations();
  const suspending = status !== "suspended";
  const target = suspending ? "suspended" : "active";

  return (
    <ReasonDialog
      description={suspending ? t("suspendBody") : t("reactivateBody")}
      done={() =>
        t("statusChanged", {
          name,
          status: t(`organizationStatus.${target}`).toLowerCase(),
        })
      }
      reasonMax={reasonMax}
      reasonMin={reasonMin}
      run={(reason) =>
        setOrganizationStatusAction({
          organizationId,
          status: target,
          reason,
        })
      }
      submitLabel={suspending ? t("suspend") : t("reactivate")}
      title={
        suspending
          ? t("suspendTitle", { name })
          : t("reactivateTitle", { name })
      }
      tone={suspending ? "destructive" : "default"}
      trigger={
        <Button
          className="justify-self-start"
          variant={suspending ? "outline" : "default"}
        >
          {suspending ? (
            <PauseCircle aria-hidden="true" />
          ) : (
            <PlayCircle aria-hidden="true" />
          )}
          {suspending ? t("suspend") : t("reactivate")}
        </Button>
      }
    />
  );
}

"use client";

import { UserCheck, UserX } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@ranza/ui";
import type { UserStatus } from "@ranza/control-plane";
import { setUserStatusAction } from "../actions";
import { ReasonDialog } from "../reason-dialog";

/**
 * Suspending a person, or reactivating one (OA-S1-24, ADR 0088).
 *
 * One dialog, two directions: what it offers is the opposite of the status the
 * person has. A suspension is the destructive tone because it signs somebody
 * out everywhere at once; a reactivation restores what they had and nothing
 * more. Both ask for the reason the audit trail keeps, and both say afterwards
 * what was done — for a suspension, how many sessions ended.
 */
export function UserStatusDialog({
  email,
  reasonMax,
  reasonMin,
  status,
  userId,
}: {
  email: string;
  reasonMax: number;
  reasonMin: number;
  status: UserStatus;
  userId: string;
}) {
  const t = useTranslations();
  const suspending = status === "active";
  const label = suspending ? t("suspendPerson") : t("reactivatePerson");

  return (
    <ReasonDialog<{ sessionsRevoked: number }>
      description={
        suspending ? t("suspendPersonBody") : t("reactivatePersonBody")
      }
      done={(result) =>
        suspending
          ? t("suspendPersonDone", { email, sessions: result.sessionsRevoked })
          : t("reactivatePersonDone", { email })
      }
      reasonMax={reasonMax}
      reasonMin={reasonMin}
      run={(reason) =>
        setUserStatusAction({
          userId,
          status: suspending ? "suspended" : "active",
          reason,
        })
      }
      submitLabel={label}
      title={
        suspending
          ? t("suspendPersonTitle", { email })
          : t("reactivatePersonTitle", { email })
      }
      tone={suspending ? "destructive" : "default"}
      trigger={
        <Button className="justify-self-start" variant="outline">
          {suspending ? (
            <UserX aria-hidden="true" />
          ) : (
            <UserCheck aria-hidden="true" />
          )}
          {label}
        </Button>
      }
    />
  );
}

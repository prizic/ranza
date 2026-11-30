"use client";

import { useState } from "react";
import { KeyRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button, Checkbox, Label } from "@ranza/ui";
import { resetUserMfaAction } from "../actions";
import { ReasonDialog } from "../reason-dialog";

/**
 * The operator-assisted second-factor reset (ADR 0070, closing the gap ADR 0010
 * left): a person who lost their authenticator and their backup codes has
 * nobody else who can let them in.
 *
 * It asks twice, on purpose, and each ask is one click. The dialog says what is
 * about to happen to the person, and a checkbox makes the operator state that
 * they confirmed who this is outside the system — the one thing the database
 * cannot check and the whole safety of the act. The reason is the audit record's
 * words. Nothing about the factor itself is shown, here or anywhere: the secret
 * and the codes are deleted unread.
 */
export function MfaResetDialog({
  email,
  reasonMax,
  reasonMin,
  userId,
}: {
  email: string;
  reasonMax: number;
  reasonMin: number;
  userId: string;
}) {
  const t = useTranslations();
  const [confirmed, setConfirmed] = useState(false);

  return (
    <ReasonDialog<{ factorsRemoved: number; sessionsRevoked: number }>
      description={t("resetBody")}
      done={(result) =>
        t("resetDone", {
          email,
          factors: result.factorsRemoved,
          sessions: result.sessionsRevoked,
        })
      }
      ready={confirmed}
      reasonMax={reasonMax}
      reasonMin={reasonMin}
      run={(reason) => resetUserMfaAction({ userId, reason })}
      submitLabel={t("resetSecondFactor")}
      title={t("resetTitle", { email })}
      tone="destructive"
      trigger={
        <Button className="justify-self-start" variant="outline">
          <KeyRound aria-hidden="true" />
          {t("resetSecondFactor")}
        </Button>
      }
    >
      <div className="flex items-start gap-2">
        <Checkbox
          checked={confirmed}
          id="identity-confirmed"
          onCheckedChange={(on) => setConfirmed(on === true)}
        />
        <Label className="font-normal" htmlFor="identity-confirmed">
          {t("resetIdentity")}
        </Label>
      </div>
    </ReasonDialog>
  );
}

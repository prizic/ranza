"use client";

import { useTranslations } from "next-intl";
import { FormError } from "@ranza/ui";
import type {
  InventoryOutcome,
  InventoryOutcomeStatus,
} from "../../../server/inventory";

const FIELDS = [
  "quantity",
  "unitCost",
  "reorderLevel",
  "counted",
  "reason",
  "sku",
  "name",
  "code",
  "category",
  "currency",
  "confirmed",
] as const;
type FieldName = (typeof FIELDS)[number];

function isField(value: string | undefined): value is FieldName {
  return (FIELDS as readonly string[]).includes(value ?? "");
}

/**
 * What a command answered, in words. A refusal is said once, where a screen
 * reader will reach it; a success is a quiet status line. `invalid` names the
 * field when the module did.
 */
export function OutcomeLine({
  outcome,
  successMessage,
}: {
  outcome: InventoryOutcome;
  /** Replaces the plain "Done." when the caller has something truer to say. */
  successMessage?: string;
}) {
  const t = useTranslations("inventory.outcomes");
  const fields = useTranslations("inventory.fields");
  if (outcome.status === "idle") return null;
  if (outcome.status === "done") {
    return (
      <p className="text-step--1 text-muted-foreground" role="status">
        {successMessage ?? t("done")}
      </p>
    );
  }
  const text =
    outcome.status === "invalid" && isField(outcome.field)
      ? t("invalidField", { field: fields(outcome.field) })
      : t(outcome.status as Exclude<InventoryOutcomeStatus, "idle" | "done">);
  return <FormError>{text}</FormError>;
}

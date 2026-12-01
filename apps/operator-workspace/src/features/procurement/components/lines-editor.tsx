"use client";

import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ItemSummary } from "@ranza/adapter-inventory";
import { Button, Combobox, Input, fieldClassName } from "@ranza/ui";
import { usePickerLabels } from "../../../lib/picker-labels";

/** One line as typed: every figure is a string until the server reads it. */
export interface LineDraft {
  key: string;
  itemId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  tax: string;
}

export function emptyLine(): LineDraft {
  return {
    key: crypto.randomUUID(),
    itemId: "",
    description: "",
    quantity: "",
    unitPrice: "",
    tax: "",
  };
}

/** The lines as the form carries them: strings, in the order they are drawn. */
export function serialiseLines(lines: readonly LineDraft[]): string {
  return JSON.stringify(
    lines.map(({ itemId, description, quantity, unitPrice, tax }) => ({
      itemId,
      description,
      quantity,
      unitPrice,
      tax,
    })),
  );
}

/**
 * The rows of an order or a request: an item, a quantity, a price, and for an
 * order a tax rate. Rows are added and removed in place; the last remaining row
 * cannot be removed, so a document never has none.
 */
export function LinesEditor({
  lines,
  items,
  mode,
  onChange,
  namespace,
}: {
  lines: readonly LineDraft[];
  items: readonly ItemSummary[];
  /** An order's lines carry a tax rate and need an item; a request's may describe one. */
  mode: "order" | "requisition";
  onChange: (lines: LineDraft[]) => void;
  namespace: "newOrder" | "requisitions";
}) {
  const t = useTranslations(`procurement.${namespace}`);
  const pickers = usePickerLabels(t("chooseItem"));
  const unitWords = useTranslations("procurement.units");
  const options = items
    .filter((candidate) => candidate.isActive)
    .map((candidate) => ({
      value: candidate.id,
      label: `${candidate.name} · ${candidate.sku}`,
      keywords: [candidate.sku, candidate.category],
    }));

  const update = (key: string, changes: Partial<LineDraft>) =>
    onChange(
      lines.map((line) => (line.key === key ? { ...line, ...changes } : line)),
    );

  return (
    <div className="grid gap-4">
      {lines.map((line, index) => {
        const item = items.find((candidate) => candidate.id === line.itemId);
        return (
          <div
            className="grid gap-3 border-b border-border pb-4 sm:grid-cols-[minmax(0,2fr)_repeat(3,minmax(0,1fr))_auto]"
            key={line.key}
          >
            <div className="grid gap-2">
              <Combobox
                id={`line-item-${index}`}
                labels={pickers}
                onValueChange={(itemId) => update(line.key, { itemId })}
                options={options}
                value={line.itemId}
              />
              {mode === "requisition" && line.itemId === "" ? (
                <Input
                  aria-label={t("description")}
                  autoComplete="off"
                  className={fieldClassName}
                  maxLength={300}
                  onChange={(event) =>
                    update(line.key, { description: event.target.value })
                  }
                  placeholder={t("descriptionPlaceholder")}
                  value={line.description}
                />
              ) : null}
            </div>
            <Input
              aria-label={`${t("quantity")} ${index + 1}${item ? ` (${unitWords(item.uom)})` : ""}`}
              autoComplete="off"
              className={fieldClassName}
              inputMode="decimal"
              onChange={(event) =>
                update(line.key, { quantity: event.target.value })
              }
              placeholder={t("quantity")}
              value={line.quantity}
            />
            <Input
              aria-label={`${mode === "order" ? t("price") : t("estimatedPrice")} ${index + 1}`}
              autoComplete="off"
              className={fieldClassName}
              inputMode="decimal"
              onChange={(event) =>
                update(line.key, { unitPrice: event.target.value })
              }
              placeholder={mode === "order" ? t("price") : t("estimatedPrice")}
              value={line.unitPrice}
            />
            {mode === "order" ? (
              <Input
                aria-label={`${t("tax")} ${index + 1}`}
                autoComplete="off"
                className={fieldClassName}
                inputMode="decimal"
                onChange={(event) =>
                  update(line.key, { tax: event.target.value })
                }
                placeholder={t("tax")}
                value={line.tax}
              />
            ) : (
              <span />
            )}
            <Button
              aria-label={t("removeLine", { number: index + 1 })}
              disabled={lines.length === 1}
              onClick={() =>
                onChange(
                  lines.filter((candidate) => candidate.key !== line.key),
                )
              }
              size="sm"
              type="button"
              variant="ghost"
            >
              <X aria-hidden className="size-4" />
            </Button>
          </div>
        );
      })}
      <div>
        <Button
          onClick={() => onChange([...lines, emptyLine()])}
          size="sm"
          type="button"
          variant="outline"
        >
          {t("addLine")}
        </Button>
      </div>
    </div>
  );
}

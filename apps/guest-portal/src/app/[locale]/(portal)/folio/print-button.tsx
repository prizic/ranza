"use client";

import { Printer } from "lucide-react";
import { Button } from "@ranza/ui";

/**
 * Opens the browser's print dialog, which is also how a statement is saved as a
 * PDF. The button is not on the paper.
 */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button
      className="h-11 px-4 print:hidden md:h-9"
      onClick={() => window.print()}
      type="button"
      variant="outline"
    >
      <Printer aria-hidden="true" />
      {label}
    </Button>
  );
}

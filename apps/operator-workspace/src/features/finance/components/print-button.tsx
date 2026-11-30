"use client";

import { Printer } from "lucide-react";
import { Button } from "@ranza/ui";

/** Opens the browser's print dialog for the page, which carries its own print styles. */
export function PrintButton({ label }: { label: string }) {
  return (
    <Button
      className="print:hidden"
      data-testid="print-receipt"
      onClick={() => window.print()}
      type="button"
      variant="outline"
    >
      <Printer aria-hidden="true" className="size-4" />
      {label}
    </Button>
  );
}

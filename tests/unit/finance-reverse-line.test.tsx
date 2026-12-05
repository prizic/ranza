/**
 * Reversing a tax line or a refund from the Folio (TX-S14-03).
 *
 * Postgres refuses to reverse a charge while a tax line still hangs off it
 * (RZT07), so a taxed charge could not be corrected unless the tax line offered
 * Reverse too. A mistaken refund likewise. These are the rows a browser run
 * would need a taxed charge and a refund seeded for: which lines offer Reverse
 * to whom, what the dialog says for each, and what the module and screen say
 * when the database refuses the order.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import { messages } from "../../apps/operator-workspace/src/messages";
import { supportedLocales } from "../../packages/i18n/src";
import { mayReverseLine } from "../../apps/operator-workspace/src/features/finance/derive";

vi.mock("../../apps/operator-workspace/src/server/finance", () => ({
  closeFolio: vi.fn(),
  postCharge: vi.fn(),
  postPayment: vi.fn(),
  reverseLine: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/node_modules/next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const { ReverseDialog } =
  await import("../../apps/operator-workspace/src/features/finance/components/folio-forms");
const { createFoliosModule, FolioRuleError, FolioWriteError } =
  await import("../../packages/ranza/folios/src");

afterEach(cleanup);

const LINE_TYPES = [
  "charge",
  "discount",
  "credit",
  "tax",
  "payment",
  "refund",
  "reversal",
  "transfer_out",
  "transfer_in",
] as const;

describe("which lines offer Reverse (TX-S14-03)", () => {
  it.each([
    ["charge", true, false],
    ["discount", true, false],
    ["credit", true, false],
    ["tax", true, false],
    ["payment", false, true],
    ["refund", false, true],
  ] as const)(
    "%s is offered to %s of charge-reversers and %s of payment-reversers",
    (lineType, byCharges, byPayments) => {
      expect(mayReverseLine(lineType, { charges: true, payments: false })).toBe(
        byCharges,
      );
      expect(mayReverseLine(lineType, { charges: false, payments: true })).toBe(
        byPayments,
      );
    },
  );

  it("offers nothing to a Staff Member who may reverse neither", () => {
    for (const lineType of LINE_TYPES) {
      expect(
        mayReverseLine(lineType, { charges: false, payments: false }),
      ).toBe(false);
    }
  });

  it("never offers a reversal, or a transfer, which are corrected elsewhere", () => {
    for (const lineType of [
      "reversal",
      "transfer_out",
      "transfer_in",
    ] as const) {
      expect(mayReverseLine(lineType, { charges: true, payments: true })).toBe(
        false,
      );
    }
  });
});

function open(
  lineType: "tax" | "refund" | "charge",
  locale: "en" | "tr" | "ar" = "en",
) {
  render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <ReverseDialog
        describe="VAT 10%"
        folio={{ currency: "TRY", unit: "A-101", who: "Elif Yılmaz" }}
        line={{
          amountMinor: 5000,
          lineId: "de000008-0000-4000-8000-000000000001",
          lineType,
          paymentMethod: lineType === "refund" ? "cash" : null,
        }}
        locale={locale}
      />
    </NextIntlClientProvider>,
  );
  fireEvent.click(
    screen.getByRole("button", { name: messages[locale].reverse }),
  );
  return screen.getByRole("dialog");
}

describe("the reverse dialog for a tax line and a refund", () => {
  it("names the tax line like a charge, with its own description", () => {
    const dialog = open("tax");
    expect(
      within(dialog).getByText(messages.en.finance.reverseChargeTitle),
    ).toBeTruthy();
    expect(within(dialog).getByText(/VAT 10%/)).toBeTruthy();
  });

  it("says a refund is being reversed, and which way the balance moves", () => {
    const dialog = open("refund");
    expect(
      within(dialog).getByText(messages.en.finance.reverseRefundTitle),
    ).toBeTruthy();
    expect(
      within(dialog).getByText(/The refund stays on the folio/),
    ).toBeTruthy();
    expect(within(dialog).queryByText(/The charge stays/)).toBeNull();
  });

  it.each(["tr", "ar"] as const)("reads a refund in %s", (locale) => {
    const dialog = open("refund", locale);
    expect(
      within(dialog).getByText(messages[locale].finance.reverseRefundTitle),
    ).toBeTruthy();
  });
});

describe("the refusal that says reverse the tax first (RZT07)", () => {
  it("is said in every language, and is not the generic refusal", () => {
    for (const locale of supportedLocales) {
      const said = messages[locale].finance.outcome.hasDependents;
      expect(said.length).toBeGreaterThan(20);
    }
    expect(messages.en.finance.outcome.hasDependents).toMatch(/tax/i);
    expect(messages.tr.finance.outcome.hasDependents).toMatch(/vergi/);
    expect(messages.ar.finance.outcome.hasDependents).toMatch(/ضريبة/);
  });

  it("keeps English and Turkish copy in its own language", () => {
    expect(messages.tr.finance.outcome.overCap).toMatch(/alınabilecek/);
    expect(messages.en.finance.outcome.overCap).toMatch(/more than/);
    expect(messages.tr.finance.outcome.nameRequired).toMatch(/ad/);
    expect(messages.en.finance.outcome.kindRequired).toMatch(/Choose/);
  });
});

describe("the module, when Postgres refuses the order (RZT07)", () => {
  function moduleThatRaises(code: string) {
    const raised = Object.assign(new Error(`Raw query failed: ${code}`), {
      meta: { driverAdapterError: { cause: { code } } },
    });
    const client = {
      $executeRawUnsafe: vi.fn().mockResolvedValue(0),
      $queryRaw: vi.fn().mockRejectedValue(raised),
    };
    const db = {
      $transaction: (run: (c: typeof client) => unknown) => run(client),
    };
    return createFoliosModule({ db: db as never });
  }
  const USER = "de000001-0000-4000-8000-000000000001";
  const LINE = "de000008-0000-4000-8000-000000000001";

  it("raises a rule error the screen can name, with the cause kept", async () => {
    const error = await moduleThatRaises("RZT07")
      .reverseLine(USER, LINE, "Taxed in error")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FolioRuleError);
    expect((error as InstanceType<typeof FolioRuleError>).rule).toBe(
      "dependent",
    );
    expect((error as Error).cause).toBeDefined();
  });

  it("still raises an ordinary refusal for a line already reversed", async () => {
    const error = await moduleThatRaises("23505")
      .reverseLine(USER, LINE, "Taxed in error")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FolioWriteError);
    expect(error).not.toBeInstanceOf(FolioRuleError);
  });

  it("lets a defect travel on as itself", async () => {
    const error = await moduleThatRaises("08006")
      .reverseLine(USER, LINE, "Taxed in error")
      .catch((e: unknown) => e);
    expect(error).not.toBeInstanceOf(FolioWriteError);
  });
});

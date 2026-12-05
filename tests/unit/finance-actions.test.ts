/**
 * The Finance screen's form fields, and what a failure says (FO-S2-05,
 * FO-S9-04).
 *
 * The integration suite proves the module. This proves the action in front of
 * it: that an amount typed with an Arabic keyboard is parsed by the same rule
 * as every other money field in the Workspace, and that a failure the module
 * did not raise as a refusal is recorded rather than shown as one more
 * "refused" nobody hears about.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const postCharge = vi.fn();
const postPayment = vi.fn();
const reverseLine = vi.fn();
const closeFolio = vi.fn();
const folioCurrency = vi.fn();
const revalidatePath = vi.fn();

// The application resolves its own copy of next, so the mock names that copy.
vi.mock("../../apps/operator-workspace/node_modules/next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePath(...args),
}));
vi.mock("../../apps/operator-workspace/src/server/viewer", () => ({
  currentViewer: async () => ({ userId: VIEWER }),
}));
vi.mock("../../apps/operator-workspace/src/server/composition", () => ({
  getComposition: () => ({
    folios: { postCharge, postPayment, reverseLine, closeFolio, folioCurrency },
  }),
}));

const VIEWER = "de000001-0000-4000-8000-000000000001";
const FOLIO = "de000007-0000-4000-8000-000000000001";
const LINE = "de000008-0000-4000-8000-000000000001";

const finance =
  await import("../../apps/operator-workspace/src/server/finance");
const { FolioAmountError, FolioRuleError, FolioWriteError } =
  await import("../../packages/ranza/folios/src");

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.append(key, value);
  return data;
}

const charge = (amount: string) =>
  form({
    locale: "ar",
    folio: FOLIO,
    description: "Minibar",
    amount,
  });

const payment = (amount: string, paymentMethod = "card") =>
  form({
    locale: "ar",
    folio: FOLIO,
    description: "Front desk payment",
    paymentMethod,
    amount,
  });

let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  for (const command of [postCharge, postPayment, reverseLine, closeFolio]) {
    command.mockReset().mockResolvedValue({});
  }
  folioCurrency.mockReset().mockResolvedValue("TRY");
  revalidatePath.mockReset();
  logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  logged.mockRestore();
});

describe("an amount typed on the Finance screen (FO-S2-05)", () => {
  it.each([
    ["١٢٫٥", "TRY", 1250],
    ["١٢,٥٠", "TRY", 1250],
    ["۱۲۵", "JPY", 125],
    ["12.5", "TRY", 1250],
    ["1.250", "KWD", 1250],
  ])("%s %s is %i minor units", async (typed, currency, minor) => {
    folioCurrency.mockResolvedValue(currency);
    await expect(finance.postCharge("idle", charge(typed))).resolves.toBe(
      "done",
    );
    expect(postCharge).toHaveBeenCalledWith(VIEWER, {
      amountMinor: minor,
      description: "Minibar",
      folioId: FOLIO,
    });
  });

  it.each([
    ["12.505", "TRY", "amountDecimals"],
    ["12.5", "JPY", "amountDecimals"],
    ["12abc", "TRY", "amountFormat"],
    ["", "TRY", "amountFormat"],
    ["9999999999999", "TRY", "amountSize"],
    ["0", "TRY", "amountZero"],
  ])(
    "%s %s is not an amount, says why, and nothing is posted",
    async (typed, currency, outcome) => {
      folioCurrency.mockResolvedValue(currency);
      await expect(finance.postCharge("idle", charge(typed))).resolves.toBe(
        outcome,
      );
      expect(postCharge).not.toHaveBeenCalled();
    },
  );

  it.each(["KWD", "JPY", "BHD", "zzz"])(
    "FO-DIFF-01: a form naming %s for a TRY Folio cannot rescale a charge",
    async (forgedCurrency) => {
      const forged = charge("12.5");
      forged.append("currency", forgedCurrency);
      await expect(finance.postCharge("idle", forged)).resolves.toBe("done");
      // Twelve lira fifty, in kuruş: the scale of the Folio's own currency.
      expect(postCharge).toHaveBeenCalledWith(VIEWER, {
        amountMinor: 1250,
        description: "Minibar",
        folioId: FOLIO,
      });
      expect(folioCurrency).toHaveBeenCalledWith(VIEWER, FOLIO);
    },
  );

  it.each(["KWD", "JPY"])(
    "FO-DIFF-01: a form naming %s for a TRY Folio cannot rescale a payment",
    async (forgedCurrency) => {
      const forged = payment("12.5");
      forged.append("currency", forgedCurrency);
      await expect(finance.postPayment("idle", forged)).resolves.toBe("done");
      expect(postPayment).toHaveBeenCalledWith(VIEWER, {
        amountMinor: 1250,
        description: "Front desk payment",
        folioId: FOLIO,
        paymentMethod: "card",
      });
    },
  );

  it("FO-DIFF-01: a Folio the viewer cannot reach has no currency, so nothing is posted and the answer is the uniform refusal", async () => {
    folioCurrency.mockResolvedValue(null);
    await expect(finance.postCharge("idle", charge("5"))).resolves.toBe(
      "refused",
    );
    await expect(finance.postPayment("idle", payment("5"))).resolves.toBe(
      "refused",
    );
    expect(postCharge).not.toHaveBeenCalled();
    expect(postPayment).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });

  it("FO-DIFF-01: a failed currency lookup is recorded and shown as the refusal it is", async () => {
    folioCurrency.mockRejectedValue(new Error("connection lost"));
    await expect(finance.postCharge("idle", charge("5"))).resolves.toBe(
      "refused",
    );
    expect(postCharge).not.toHaveBeenCalled();
    expect(logged).toHaveBeenCalledOnce();
  });

  it("FIN-04: reads the grouping of the language the amount was typed in", async () => {
    await expect(
      finance.postCharge(
        "idle",
        form({
          locale: "tr",
          folio: FOLIO,
          description: "Minibar",
          amount: "1.250,00",
        }),
      ),
    ).resolves.toBe("done");
    await expect(
      finance.postCharge(
        "idle",
        form({
          locale: "en",
          folio: FOLIO,
          description: "Minibar",
          amount: "1,250.00",
        }),
      ),
    ).resolves.toBe("done");
    expect(postCharge).toHaveBeenNthCalledWith(1, VIEWER, {
      amountMinor: 125000,
      description: "Minibar",
      folioId: FOLIO,
    });
    expect(postCharge).toHaveBeenNthCalledWith(2, VIEWER, {
      amountMinor: 125000,
      description: "Minibar",
      folioId: FOLIO,
    });
  });

  it.each([
    ["", "descriptionRequired"],
    ["   ", "descriptionRequired"],
    ["x".repeat(201), "descriptionTooLong"],
  ])("a description of %j is refused as %s", async (description, outcome) => {
    await expect(
      finance.postCharge(
        "idle",
        form({
          locale: "en",
          folio: FOLIO,
          description,
          amount: "5",
        }),
      ),
    ).resolves.toBe(outcome);
    expect(postCharge).not.toHaveBeenCalled();
  });

  it("posts a payment with valid payment method", async () => {
    await expect(
      finance.postPayment("idle", payment("50", "card")),
    ).resolves.toBe("done");
    expect(postPayment).toHaveBeenCalledWith(VIEWER, {
      amountMinor: 5000,
      description: "Front desk payment",
      folioId: FOLIO,
      paymentMethod: "card",
    });
  });

  it.each(["bitcoin", ""])(
    "FIN-06: a payment method of %j is asked for, not defaulted",
    async (method) => {
      await expect(
        finance.postPayment("idle", payment("50", method)),
      ).resolves.toBe("methodRequired");
      expect(postPayment).not.toHaveBeenCalled();
    },
  );
});

describe("what a failed action says (FO-S9-04)", () => {
  const commands = [
    ["postCharge", postCharge, () => finance.postCharge("idle", charge("5"))],
    [
      "postPayment",
      postPayment,
      () => finance.postPayment("idle", payment("5")),
    ],
    [
      "reverseLine",
      reverseLine,
      () =>
        finance.reverseLine(
          "idle",
          form({ locale: "en", line: LINE, reason: "Charged in error" }),
        ),
    ],
    [
      "closeFolio",
      closeFolio,
      () => finance.closeFolio("idle", form({ locale: "en", folio: FOLIO })),
    ],
  ] as const;

  for (const [name, command, act] of commands) {
    it(`${name}: a refusal is the answer, and is not recorded`, async () => {
      command.mockRejectedValue(new FolioWriteError("refused"));
      await expect(act()).resolves.toBe("refused");
      expect(logged).not.toHaveBeenCalled();
    });

    it(`${name}: anything else reads the same and is recorded`, async () => {
      const lost = new Error("Connection terminated unexpectedly");
      command.mockRejectedValue(lost);
      await expect(act()).resolves.toBe("refused");
      expect(logged).toHaveBeenCalledWith(
        `${name} failed unexpectedly`,
        expect.any(Object),
        lost,
      );
    });
  }

  it("a reversal refused for a tax or discount still on the line says so (TX-S14-03)", async () => {
    reverseLine.mockRejectedValue(
      new FolioRuleError("dependants", "dependent"),
    );
    await expect(
      finance.reverseLine(
        "idle",
        form({ locale: "en", line: LINE, reason: "Charged in error" }),
      ),
    ).resolves.toBe("hasDependents");
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    ["x", "reasonTooShort"],
    ["  ab  ", "reasonTooShort"],
    ["x".repeat(201), "reasonTooLong"],
  ])(
    "a reversal reason of %j is something the viewer can fix: %s",
    async (reason, outcome) => {
      await expect(
        finance.reverseLine("idle", form({ locale: "en", line: LINE, reason })),
      ).resolves.toBe(outcome);
      expect(reverseLine).not.toHaveBeenCalled();
      expect(logged).not.toHaveBeenCalled();
    },
  );

  it("an amount error the module raises after our own checks is a defect, recorded", async () => {
    postCharge.mockRejectedValue(new FolioAmountError("slipped through"));
    await expect(finance.postCharge("idle", charge("5"))).resolves.toBe(
      "refused",
    );
    expect(logged).toHaveBeenCalled();
  });
});

describe("an id the form did not render", () => {
  it("is refused before the module, and is not an incident", async () => {
    await expect(
      finance.closeFolio("idle", form({ locale: "en", folio: "not-an-id" })),
    ).resolves.toBe("refused");
    await expect(
      finance.reverseLine(
        "idle",
        form({ locale: "en", line: "", reason: "Charged in error" }),
      ),
    ).resolves.toBe("refused");
    await expect(
      finance.postCharge(
        "idle",
        form({
          locale: "en",
          folio: "x",
          description: "M",
          amount: "5",
        }),
      ),
    ).resolves.toBe("refused");
    expect(closeFolio).not.toHaveBeenCalled();
    expect(reverseLine).not.toHaveBeenCalled();
    expect(postCharge).not.toHaveBeenCalled();
    expect(logged).not.toHaveBeenCalled();
  });
});

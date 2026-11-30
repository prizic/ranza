/**
 * The parts of the Turkey pack that need no database (ADR 0083).
 *
 * What the module does with one is in tests/integration/turkey-pack.test.ts and
 * tests/database/turkey_pack.test.sql; this holds the identifiers, the text
 * that is built, the money formatting and the transport, which are pure.
 */
import { describe, expect, it, vi } from "vitest";
import {
  buildKbsPayload,
  buildUblInvoice,
  createHttpTransport,
  DOCUMENT_NUMBER_PLACEHOLDER,
  formatBasisPoints,
  formatMinor,
  maskIdentityNumber,
  TurkeyPackInputError,
  TurkeyPackRefusedError,
  taxTypeCode,
  validateTcKimlik,
  validateVkn,
  type KbsReport,
  type UblInvoiceInput,
} from "../../packages/ranza/turkey-pack/src";
import { refusal } from "../../packages/ranza/turkey-pack/src/refusals";
import { sha256Hex } from "../../packages/ranza/turkey-pack/src/xml";

describe("the identifiers", () => {
  it("accepts a T.C. kimlik number whose two derived digits hold", () => {
    expect(validateTcKimlik("10000000146")).toBe(true);
    expect(validateTcKimlik("11111111110")).toBe(true);
  });

  it("TR-S5-41: refuses one that fails either digit, starts with zero, or is the wrong shape", () => {
    expect(validateTcKimlik("10000000147")).toBe(false);
    expect(validateTcKimlik("10000000156")).toBe(false);
    expect(validateTcKimlik("00000000000")).toBe(false);
    expect(validateTcKimlik("1000000014")).toBe(false);
    expect(validateTcKimlik("1000000014a")).toBe(false);
    expect(validateTcKimlik("")).toBe(false);
  });

  it("accepts a VKN whose last digit is derived from the first nine", () => {
    expect(validateVkn("1234567890")).toBe(true);
    expect(validateVkn("0010010010")).toBe(true);
  });

  it("refuses a VKN with a wrong check digit or the wrong shape", () => {
    expect(validateVkn("1234567891")).toBe(false);
    expect(validateVkn("123456789")).toBe(false);
    expect(validateVkn("12345678901")).toBe(false);
    expect(validateVkn("123456789A")).toBe(false);
  });

  it("TR-S5-40: masks to the last four, and shows nothing of a number of four or fewer", () => {
    expect(maskIdentityNumber("10000000146")).toBe("*******0146");
    expect(maskIdentityNumber("U1234567")).toBe("****4567");
    expect(maskIdentityNumber("1234")).toBe("****");
    expect(maskIdentityNumber("123")).toBe("***");
    expect(maskIdentityNumber("")).toBe("");
  });
});

describe("money", () => {
  it("writes minor units as a decimal by integer arithmetic", () => {
    expect(formatMinor(123000n)).toBe("1230.00");
    expect(formatMinor(5)).toBe("0.05");
    expect(formatMinor(0)).toBe("0.00");
    expect(formatMinor(-2000n)).toBe("-20.00");
    expect(formatMinor(10n ** 17n + 1n)).toBe("1000000000000000.01");
  });

  it("does not round what a float would", () => {
    // 0.1 + 0.2 style traps: 1.15 as a float is 1.149999..., as minor units it is exact.
    expect(formatMinor(115)).toBe("1.15");
    expect(formatMinor(9007199254740993n)).toBe("90071992547409.93");
  });

  it("writes a rate in basis points as a percentage", () => {
    expect(formatBasisPoints(1000)).toBe("10.00");
    expect(formatBasisPoints(200)).toBe("2.00");
    expect(formatBasisPoints(50)).toBe("0.50");
  });
});

const report: KbsReport = {
  facilityCode: "KBS-GALATA-01",
  facilityType: "hotel",
  eventKind: "check_in",
  stayId: "c7ff0000-0000-4000-8000-000000000001",
  fullName: "Ayşe <Yılmaz> & Co",
  dateOfBirth: "1990-04-12",
  nationality: "TR",
  documentType: "tc_kimlik",
  documentNumber: "10000000146",
  unitName: "R101",
  startsOn: "2026-12-01",
  endsOn: "2026-12-04",
};

describe("the KBS report", () => {
  it("is the same bytes read twice, so a download can be checked against its hash", () => {
    expect(buildKbsPayload(report)).toEqual(buildKbsPayload({ ...report }));
  });

  it("carries the whole number in the report sent and not in the one kept", () => {
    const payload = buildKbsPayload(report);
    expect(payload.xml).toContain("<KimlikNo>10000000146</KimlikNo>");
    expect(payload.maskedXml).toContain("<KimlikNo>*******0146</KimlikNo>");
    expect(payload.maskedXml).not.toContain("10000000146");
  });

  it("TR-S5-42: hashes the report as sent, not the masked one", () => {
    const payload = buildKbsPayload(report);
    expect(payload.sha256).toBe(sha256Hex(payload.xml));
    expect(payload.sha256).not.toBe(sha256Hex(payload.maskedXml));
    expect(payload.sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("changes the hash when the Guest's particulars change", () => {
    const moved = buildKbsPayload({ ...report, documentNumber: "11111111110" });
    expect(moved.sha256).not.toBe(buildKbsPayload(report).sha256);
  });

  it("escapes what a name may contain", () => {
    const { xml } = buildKbsPayload(report);
    expect(xml).toContain("Ayşe &lt;Yılmaz&gt; &amp; Co");
    expect(xml).not.toContain("<Yılmaz>");
  });

  it("leaves out what is not known rather than writing an empty element", () => {
    const { xml } = buildKbsPayload({
      ...report,
      dateOfBirth: null,
      nationality: null,
    });
    expect(xml).not.toContain("DogumTarihi");
    expect(xml).not.toContain("Uyruk");
  });

  it("starts with the XML declaration the ledger requires", () => {
    expect(buildKbsPayload(report).maskedXml.startsWith("<?xml")).toBe(true);
  });
});

const invoice: UblInvoiceInput = {
  kind: "e_arsiv",
  ettn: "c7e70000-0000-4000-8000-000000000001",
  issueDate: "2026-12-01",
  issueTime: "14:30:00",
  currency: "TRY",
  supplier: {
    name: "Galata Otelcilik AS",
    taxId: "1234567890",
    taxOffice: "Beyoğlu VD",
  },
  customer: { name: "Ayşe Yılmaz", taxId: null, taxOffice: null },
  charges: [
    { id: "c1", description: "Room, 3 nights", amountMinor: 100000n },
    { id: "c2", description: "Breakfast", amountMinor: 5000n },
    { id: "c3", description: "Accommodation", amountMinor: 20000n },
  ],
  allowancesMinor: 2000n,
  taxes: [
    {
      parentLineId: "c1",
      amountMinor: 10000n,
      taxType: "vat",
      taxName: "KDV10",
      rateBps: 1000,
    },
    {
      parentLineId: "c2",
      amountMinor: 500n,
      taxType: "vat",
      taxName: "KDV10",
      rateBps: 1000,
    },
    {
      parentLineId: "c3",
      amountMinor: 400n,
      taxType: "accommodation_tax",
      taxName: "KONAKLAMA2",
      rateBps: 200,
    },
  ],
  note: null,
};

describe("the UBL-TR invoice", () => {
  const xml = buildUblInvoice(invoice);

  it("names its number by the placeholder, once, for the database to fill", () => {
    expect(xml.split(DOCUMENT_NUMBER_PLACEHOLDER)).toHaveLength(2);
    expect(xml).toContain(`<cbc:ID>${DOCUMENT_NUMBER_PLACEHOLDER}</cbc:ID>`);
  });

  it("carries the ETTN the database will be given", () => {
    expect(xml).toContain(`<cbc:UUID>${invoice.ettn}</cbc:UUID>`);
  });

  it("TR-S5-43: states the totals exactly, in lira from minor units", () => {
    expect(xml).toContain(
      '<cbc:LineExtensionAmount currencyID="TRY">1250.00</cbc:LineExtensionAmount>',
    );
    expect(xml).toContain(
      '<cbc:TaxExclusiveAmount currencyID="TRY">1230.00</cbc:TaxExclusiveAmount>',
    );
    expect(xml).toContain(
      '<cbc:TaxAmount currencyID="TRY">109.00</cbc:TaxAmount>',
    );
    expect(xml).toContain(
      '<cbc:TaxInclusiveAmount currencyID="TRY">1339.00</cbc:TaxInclusiveAmount>',
    );
    expect(xml).toContain(
      '<cbc:PayableAmount currencyID="TRY">1339.00</cbc:PayableAmount>',
    );
    expect(xml).toContain(
      '<cbc:AllowanceTotalAmount currencyID="TRY">20.00</cbc:AllowanceTotalAmount>',
    );
  });

  it("subtotals KDV and the accommodation tax apart, each on what it was charged on", () => {
    expect(xml).toContain("<cbc:TaxTypeCode>0015</cbc:TaxTypeCode>");
    expect(xml).toContain("<cbc:TaxTypeCode>0059</cbc:TaxTypeCode>");
    expect(xml).toContain(
      '<cbc:TaxableAmount currencyID="TRY">1050.00</cbc:TaxableAmount>',
    );
    expect(xml).toContain(
      '<cbc:TaxableAmount currencyID="TRY">200.00</cbc:TaxableAmount>',
    );
    expect(xml).toContain("<cbc:Percent>10.00</cbc:Percent>");
    expect(xml).toContain("<cbc:Percent>2.00</cbc:Percent>");
  });

  it("has a line for each charge and counts them", () => {
    expect(xml).toContain("<cbc:LineCountNumeric>3</cbc:LineCountNumeric>");
    expect(xml.match(/<cac:InvoiceLine>/g)).toHaveLength(3);
  });

  it("uses the e-Arsiv profile, and the buyer identifier of an unnamed individual", () => {
    expect(xml).toContain("<cbc:ProfileID>EARSIVFATURA</cbc:ProfileID>");
    expect(xml).toContain('<cbc:ID schemeID="TCKN">11111111111</cbc:ID>');
    expect(xml).toContain('<cbc:ID schemeID="VKN">1234567890</cbc:ID>');
  });

  it("uses the e-Fatura profile and the buyer's own VKN for a company", () => {
    const company = buildUblInvoice({
      ...invoice,
      kind: "e_fatura",
      customer: {
        name: "Galata Gıda AŞ",
        taxId: "0010010010",
        taxOffice: "Beyoğlu",
      },
    });
    expect(company).toContain("<cbc:ProfileID>TEMELFATURA</cbc:ProfileID>");
    expect(company).toContain('<cbc:ID schemeID="VKN">0010010010</cbc:ID>');
  });

  it("forms no float: every amount is an exact decimal of two places", () => {
    const amounts = [...xml.matchAll(/currencyID="TRY">(-?[0-9.]+)</g)].map(
      (m) => m[1]!,
    );
    expect(amounts.length).toBeGreaterThan(10);
    for (const amount of amounts) expect(amount).toMatch(/^-?\d+\.\d{2}$/);
  });

  it("is the same text built twice", () => {
    expect(buildUblInvoice(invoice)).toBe(xml);
  });

  it("escapes a description and writes no allowance when there is none", () => {
    const plain = buildUblInvoice({
      ...invoice,
      allowancesMinor: 0n,
      charges: [{ id: "c1", description: "Room & <board>", amountMinor: 100n }],
      taxes: [],
    });
    expect(plain).toContain("Room &amp; &lt;board&gt;");
    expect(plain).not.toContain("AllowanceCharge");
  });

  it("gives the two taxes of a lodging their codes, and anything else 9999", () => {
    expect(taxTypeCode("vat")).toBe("0015");
    expect(taxTypeCode("accommodation_tax")).toBe("0059");
    expect(taxTypeCode("city_tax")).toBe("9999");
    expect(taxTypeCode(null)).toBe("9999");
  });
});

describe("the refusals", () => {
  const raisedAs = (code: string) =>
    Object.assign(new Error(`${code}: x`), { code });

  it("TR-S5-44: turns a named SQLSTATE into a reason", () => {
    expect(refusal(raisedAs("RZF06"))).toMatchObject({
      reason: "document_totals_changed",
    });
    expect(refusal(raisedAs("RZF10"))).toMatchObject({
      reason: "document_exists",
    });
    expect(refusal(raisedAs("RZK04"))).toMatchObject({ reason: "kbs_off" });
    expect(refusal(raisedAs("RZV04"))).toMatchObject({
      reason: "no_legal_hold",
    });
    expect(refusal(raisedAs("RZG05"))).toMatchObject({
      reason: "erasure_blocked",
    });
    expect(refusal(raisedAs("42501"))).toBeInstanceOf(TurkeyPackRefusedError);
  });

  it("turns a bad input into a field", () => {
    expect(refusal(raisedAs("RZF09"))).toMatchObject({ field: "buyer" });
    expect(refusal(raisedAs("RZK01"))).toBeInstanceOf(TurkeyPackInputError);
  });

  it("reads the code from a Prisma-wrapped driver error too", () => {
    const wrapped = {
      message: "boom",
      meta: { driverAdapterError: { cause: { code: "RZF05" } } },
    };
    expect(refusal(wrapped)).toMatchObject({ reason: "key_reused" });
  });

  it("hands back what it does not know, so an outage is not called a refusal", () => {
    const outage = new Error("connection reset");
    expect(refusal(outage)).toBe(outage);
  });
});

describe("the HTTP transport", () => {
  const request = {
    path: "/kbs/sandbox/reports",
    body: "<x/>",
    idempotencyKey: "kbs:abc12345",
  };
  const answer = (status: number, body: string) =>
    new Response(body, { status });

  function transport(
    fetchImpl: typeof fetch,
    extra: Record<string, unknown> = {},
  ) {
    return createHttpTransport({
      baseUrl: "https://sandbox.example.test",
      fetch: fetchImpl,
      sleep: async () => undefined,
      timeoutMs: 50,
      ...extra,
    });
  }

  it("posts the body with the idempotency key and returns the reference", async () => {
    const fetchImpl = vi.fn(async () =>
      answer(200, JSON.stringify({ reference: "KBS-1" })),
    );
    const result = await transport(fetchImpl as unknown as typeof fetch, {
      token: "t0ken",
    }).post(request);
    expect(result).toEqual({ outcome: "accepted", reference: "KBS-1" });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://sandbox.example.test/kbs/sandbox/reports");
    expect(init.method).toBe("POST");
    expect(init.body).toBe("<x/>");
    expect(init.headers).toMatchObject({
      "idempotency-key": "kbs:abc12345",
      authorization: "Bearer t0ken",
    });
  });

  it("reads a plain-text reference", async () => {
    const fetchImpl = vi.fn(async () => answer(200, "REF-77\n"));
    expect(
      await transport(fetchImpl as unknown as typeof fetch).post(request),
    ).toEqual({
      outcome: "accepted",
      reference: "REF-77",
    });
  });

  it("does not retry a refusal by the service, which would be refused again", async () => {
    const fetchImpl = vi.fn(async () => answer(422, "bad document"));
    const result = await transport(fetchImpl as unknown as typeof fetch).post(
      request,
    );
    expect(result).toMatchObject({ outcome: "rejected" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("retries a 5xx and gives up as unavailable", async () => {
    const fetchImpl = vi.fn(async () => answer(503, ""));
    const result = await transport(fetchImpl as unknown as typeof fetch, {
      retries: 2,
    }).post(request);
    expect(result).toMatchObject({ outcome: "unavailable" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("recovers when a retry succeeds", async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(answer(500, ""))
      .mockResolvedValueOnce(answer(200, JSON.stringify({ reference: "R2" })));
    expect(
      await transport(fetchImpl as unknown as typeof fetch).post(request),
    ).toEqual({
      outcome: "accepted",
      reference: "R2",
    });
  });

  it("calls an unanswered request unavailable once the timeout passes", async () => {
    const fetchImpl = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
    );
    const result = await transport(fetchImpl as unknown as typeof fetch, {
      retries: 0,
    }).post(request);
    expect(result).toMatchObject({ outcome: "unavailable" });
    expect((result as { message: string }).message).toContain("50 ms");
  });

  it("TR-S5-45: opens the breaker after repeated failures and closes it after the cooldown", async () => {
    let clock = 0;
    const fetchImpl = vi.fn(async () => answer(503, ""));
    const guarded = transport(fetchImpl as unknown as typeof fetch, {
      retries: 0,
      breakerThreshold: 2,
      breakerCooldownMs: 1000,
      now: () => clock,
    });
    await guarded.post(request);
    await guarded.post(request);
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    const shut = await guarded.post(request);
    expect(shut).toMatchObject({ outcome: "unavailable" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    clock = 1500;
    await guarded.post(request);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("calls an accepted answer with no reference unavailable, not a success", async () => {
    const fetchImpl = vi.fn(async () => answer(200, "  "));
    expect(
      await transport(fetchImpl as unknown as typeof fetch, {
        retries: 0,
      }).post(request),
    ).toMatchObject({
      outcome: "unavailable",
    });
  });
});

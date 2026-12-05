import { describe, expect, it, vi } from "vitest";
import {
  createPasswordResetSender,
  queueBookingConfirmationEmail,
  queueOverdueInstalmentAlert,
  queuePortalInvitationEmail,
  queueStaffInvitationEmail,
  renderMessage,
  TEMPLATE_KEYS,
  type TemplateData,
  type TemplateKey,
} from "../../packages/adapters/ranza-notifications/src";

const LOCALES = ["tr", "en", "ar"] as const;
const URL_WITH_TOKEN =
  "https://workspace.example.test/en/accept-invitation?token=SECRET-TOKEN";

const DATA: TemplateData = {
  staff_invitation: {
    recipientName: "Amal",
    organizationName: "Deniz Otelleri",
    roleName: "Front desk",
    acceptUrl: URL_WITH_TOKEN,
    expiresAt: "2026-12-14T09:30:00Z",
  },
  portal_invitation: {
    recipientName: "Amal",
    organizationName: "Deniz Otelleri",
    portalUrl: "https://portal.example.test/invite/SECRET",
    expiresAt: "2026-12-14T09:30:00Z",
  },
  password_reset: {
    recipientName: "Amal",
    resetUrl: "https://workspace.example.test/ar/reset-password?token=abc",
    expiresInMinutes: 60,
  },
  booking_confirmation: {
    recipientName: "Amal",
    organizationName: "Deniz Otelleri",
    reference: "RZ-2041",
    arrivalDate: "2026-12-01",
    departureDate: "2026-12-05",
    unitName: "Room 204",
    totalMinor: 1_250_000,
    currency: "TRY",
  },
  booking_request_received: {
    recipientName: "Amal",
    organizationName: "Deniz Otelleri",
    reference: "RZ-2042",
    arrivalDate: "2026-12-01",
    departureDate: "2026-12-05",
    unitName: "Room 204",
    totalMinor: 1_250_000,
    currency: "TRY",
  },
  inventory_low_stock_alert: {
    organizationName: "Deniz Otelleri",
    propertyName: "Kadıköy",
    itemName: "Bath towel",
    itemSku: "TWL-01",
    locationName: "Linen store",
    uom: "piece",
    onHandMilli: 12_000,
    reorderLevelMilli: 20_000,
  },
  overdue_instalment_alert: {
    audience: "resident",
    recipientName: "Amal",
    residentName: "Amal",
    organizationName: "Deniz Otelleri",
    amountMinor: 150_000,
    currency: "TRY",
    dueDate: "2026-11-15",
  },
  guardian_leave_alert: {
    recipientName: "Mr Veli",
    residentName: "Amal",
    organizationName: "Deniz Yurdu",
    decision: "approved",
    fromNight: "2026-12-04",
    toNight: "2026-12-06",
  },
  guardian_absence_alert: {
    recipientName: "Mr Veli",
    residentName: "Amal",
    organizationName: "Deniz Yurdu",
    night: "2026-12-03",
  },
};

describe("every template in every language", () => {
  const cases = TEMPLATE_KEYS.flatMap((key) =>
    LOCALES.map((locale) => [key, locale] as const),
  );

  it.each(cases)(
    "NT-S1-52: %s in %s says something, in a document that knows its direction",
    (key, locale) => {
      const message = renderMessage(key, locale, DATA[key] as never);

      expect(message.subject.length).toBeGreaterThan(5);
      expect(message.subject).not.toMatch(/[\r\n]/);
      expect(message.subject).not.toMatch(/\{\w+\}/);
      expect(message.bodyText).not.toMatch(/\{\w+\}/);
      expect(message.bodyHtml).toContain(
        `<html lang="${locale}" dir="${locale === "ar" ? "rtl" : "ltr"}">`,
      );
      expect(message.bodyHtml).toContain(
        `<body dir="${locale === "ar" ? "rtl" : "ltr"}"`,
      );
      expect(message.bodyHtml).toContain(
        `text-align:${locale === "ar" ? "right" : "left"}`,
      );
    },
  );

  it.each(LOCALES)(
    "NT-S1-52: the three languages do not say the same thing: %s differs from English",
    (locale) => {
      if (locale === "en") return;
      for (const key of TEMPLATE_KEYS) {
        expect(
          renderMessage(key, locale, DATA[key] as never).bodyText,
        ).not.toBe(renderMessage(key, "en", DATA[key] as never).bodyText);
      }
    },
  );

  it("NT-S1-52: carries the action link in the text and in the html, for the templates that have one", () => {
    for (const key of [
      "staff_invitation",
      "portal_invitation",
      "password_reset",
    ] as TemplateKey[]) {
      const data = DATA[key] as Record<string, string>;
      const url = data.acceptUrl ?? data.portalUrl ?? data.resetUrl;
      for (const locale of LOCALES) {
        const message = renderMessage(key, locale, DATA[key] as never);
        expect(message.bodyText).toContain(url);
        expect(message.bodyHtml).toContain(
          `href="${new URL(url as string).href}"`,
        );
      }
    }
  });

  it("NT-S1-52: names the expiry of a password reset in minutes, in each language", () => {
    for (const locale of LOCALES) {
      expect(
        renderMessage("password_reset", locale, DATA.password_reset).bodyText,
      ).toContain("60");
    }
  });
});

describe("what a person's words can do to a message", () => {
  const hostile = '<script>alert(1)</script> & "quotes"';

  it("NT-S1-53: escapes a name in the html and leaves the text as it was typed", () => {
    const message = renderMessage("staff_invitation", "en", {
      ...DATA.staff_invitation,
      recipientName: hostile,
      organizationName: hostile,
    });
    expect(message.bodyHtml).not.toContain("<script>");
    expect(message.bodyHtml).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;",
    );
    expect(message.bodyText).toContain(hostile);
  });

  it("NT-S1-53: keeps a line break out of the subject, where it would end the header", () => {
    const message = renderMessage("staff_invitation", "en", {
      ...DATA.staff_invitation,
      organizationName: "Deniz\r\nBcc: attacker@example.test",
    });
    expect(message.subject).not.toMatch(/[\r\n]/);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    "not a url",
    "//evil.test",
  ])("NT-S1-53: refuses %s as a link", (bad) => {
    expect(() =>
      renderMessage("password_reset", "en", {
        ...DATA.password_reset,
        resetUrl: bad,
      }),
    ).toThrow(RangeError);
  });

  it("NT-S1-53: escapes a link's own quotes so it cannot leave the attribute", () => {
    const message = renderMessage("password_reset", "en", {
      ...DATA.password_reset,
      resetUrl: 'https://workspace.example.test/reset?token=a"onmouseover="x',
    });
    expect(message.bodyHtml).not.toContain('"onmouseover="x"');
  });
});

describe("how dates and money are written", () => {
  it("NT-S1-54: writes a date in each language, and Arabic with Western digits on the Gregorian calendar", () => {
    const text = (locale: "tr" | "en" | "ar") =>
      renderMessage("booking_confirmation", locale, DATA.booking_confirmation)
        .bodyText;
    expect(text("en")).toContain("1 December 2026");
    expect(text("tr")).toContain("1 Aralık 2026");
    expect(text("ar")).toMatch(/1 ديسمبر 2026/);
    expect(text("ar")).not.toMatch(/[٠-٩]/);
  });

  it("NT-S1-54: writes an amount in its currency, from minor units", () => {
    expect(
      renderMessage(
        "overdue_instalment_alert",
        "tr",
        DATA.overdue_instalment_alert,
      ).bodyText,
    ).toMatch(/₺\s?1\.500,00/);
    expect(
      renderMessage(
        "overdue_instalment_alert",
        "en",
        DATA.overdue_instalment_alert,
      ).bodyText,
    ).toContain("TRY");
  });

  it("NT-S1-54: does not divide a currency with no decimals by a hundred", () => {
    const message = renderMessage("overdue_instalment_alert", "en", {
      ...DATA.overdue_instalment_alert,
      currency: "JPY",
      amountMinor: 1500,
    });
    expect(message.bodyText).toMatch(/1,500/);
  });
});

describe("overdue instalments", () => {
  it("NT-S1-55: writes to a guardian about the Resident, and to the Resident about themselves", () => {
    const resident = renderMessage(
      "overdue_instalment_alert",
      "tr",
      DATA.overdue_instalment_alert,
    );
    const guardian = renderMessage("overdue_instalment_alert", "tr", {
      ...DATA.overdue_instalment_alert,
      audience: "guardian",
      recipientName: "Veli Bey",
      residentName: "Ece",
    });
    expect(resident.bodyText).toContain("taksitiniz");
    expect(guardian.bodyText).toContain("Ece adına");
    expect(guardian.subject).toContain("Ece");
  });

  it("NT-S1-55: is an sms with no subject and no markup when the channel is sms", () => {
    const sms = renderMessage(
      "overdue_instalment_alert",
      "tr",
      DATA.overdue_instalment_alert,
      "sms",
    );
    expect(sms.subject).toBe("");
    expect(sms.bodyHtml).toBeNull();
    expect(sms.bodyText).toContain("Deniz Otelleri");
  });
});

describe("greeting", () => {
  it("NT-S1-55: is used without a name when there is none", () => {
    const message = renderMessage("password_reset", "en", {
      ...DATA.password_reset,
      recipientName: undefined,
    });
    expect(message.bodyText.startsWith("Hello,")).toBe(true);
  });
});

describe("queueing", () => {
  function tx() {
    return { $executeRawUnsafe: vi.fn(async () => 1) };
  }
  const ORG = "a2000000-0000-4000-8000-000000000001";

  function keyOf(client: ReturnType<typeof tx>): string {
    const call = client.$executeRawUnsafe.mock.calls[0] as unknown as unknown[];
    return String(call[9]);
  }

  it("NT-S1-56: keys a staff invitation by a digest of its link, never the link", async () => {
    const client = tx();
    await queueStaffInvitationEmail(client, {
      ...DATA.staff_invitation,
      organizationId: ORG,
      locale: "tr",
      recipientEmail: "amal@example.test",
    });
    const key = keyOf(client);
    expect(key).toMatch(/^staff_invitation:[0-9a-f]{24}$/);
    expect(key).not.toContain("SECRET-TOKEN");
    expect(JSON.stringify(client.$executeRawUnsafe.mock.calls[0])).toContain(
      "staff_invitation",
    );
  });

  it("NT-S1-56: is one key for one link and another for a renewed one", async () => {
    const [a, b, c] = [tx(), tx(), tx()];
    const input = {
      ...DATA.staff_invitation,
      organizationId: ORG,
      locale: "en" as const,
      recipientEmail: "a@example.test",
    };
    await queueStaffInvitationEmail(a, input);
    await queueStaffInvitationEmail(b, input);
    await queueStaffInvitationEmail(c, {
      ...input,
      acceptUrl: `${URL_WITH_TOKEN}2`,
    });
    expect(keyOf(a)).toBe(keyOf(b));
    expect(keyOf(a)).not.toBe(keyOf(c));
  });

  it("NT-S1-56: queues the portal invitation and the booking confirmation under their own names", async () => {
    const portal = tx();
    await queuePortalInvitationEmail(portal, {
      ...DATA.portal_invitation,
      organizationId: ORG,
      locale: "ar",
      recipientEmail: "g@example.test",
    });
    expect(keyOf(portal)).toMatch(/^portal_invitation:/);

    const booking = tx();
    await queueBookingConfirmationEmail(booking, {
      ...DATA.booking_confirmation,
      organizationId: ORG,
      locale: "en",
      recipientEmail: "g@example.test",
      reservationId: "res-1",
    });
    expect(keyOf(booking)).toBe("booking_confirmation:res-1");
  });

  it("NT-S1-56: sends an overdue alert once per instalment, audience, channel and day", async () => {
    const client = tx();
    await queueOverdueInstalmentAlert(client, {
      ...DATA.overdue_instalment_alert,
      audience: "guardian",
      organizationId: ORG,
      locale: "tr",
      channel: "sms",
      recipientAddress: "+905550000000",
      instalmentId: "inst-1",
      alertDate: "2026-11-30",
    });
    expect(keyOf(client)).toBe(
      "overdue_instalment_alert:inst-1:guardian:sms:2026-11-30",
    );
    const values = client.$executeRawUnsafe.mock
      .calls[0] as unknown as unknown[];
    expect(values[2]).toBe("sms");
    expect(values[8]).toBeNull();
  });
});

describe("the password reset sender", () => {
  const provider = (
    callback: string,
    host = "https://workspace.example.test",
  ) =>
    `${host}/api/auth/reset-password/TOKEN123?callbackURL=${encodeURIComponent(callback)}`;

  function sender(
    overrides: Partial<Parameters<typeof createPasswordResetSender>[0]> = {},
  ) {
    const send = vi.fn(async () => ({
      outcome: "sent" as const,
      providerStatus: "200",
    }));
    return {
      send,
      run: createPasswordResetSender({
        emailTransport: { send },
        fallbackLocale: "tr",
        expiresInMinutes: 60,
        publicOrigin: "https://app.example.test/some/path",
        allowRequestOrigin: false,
        ...overrides,
      }),
    };
  }
  const input = (url: string) => ({
    email: "amal@example.test",
    name: "Amal",
    token: "TOKEN123",
    url,
  });

  it("NT-S1-57: builds the link on the configured origin, not the host the request arrived on", async () => {
    const { send, run } = sender();
    await run(
      input(provider("/en/reset-password", "https://evil.example.test")),
    );
    const sent = send.mock.calls[0]?.[0] as unknown as {
      text: string;
      to: string;
    };
    expect(sent.to).toBe("amal@example.test");
    expect(sent.text).toContain(
      "https://app.example.test/en/reset-password?token=TOKEN123",
    );
    expect(sent.text).not.toContain("evil.example.test");
  });

  it("NT-S1-57: writes in the language the person asked in, and in the fallback when the request named none", async () => {
    const ar = sender();
    await ar.run(input(provider("/ar/reset-password")));
    expect(
      (ar.send.mock.calls[0]?.[0] as unknown as { locale: string }).locale,
    ).toBe("ar");
    expect(
      (ar.send.mock.calls[0]?.[0] as unknown as { html: string }).html,
    ).toContain('dir="rtl"');

    const none = sender();
    await none.run(input(provider("")));
    expect(
      (none.send.mock.calls[0]?.[0] as unknown as { locale: string }).locale,
    ).toBe("tr");

    const other = sender();
    await other.run(input(provider("/fr/reset-password")));
    expect(
      (other.send.mock.calls[0]?.[0] as unknown as { locale: string }).locale,
    ).toBe("tr");
  });

  it("NT-S1-57: keys the send by a digest of the token, never the token", async () => {
    const { send, run } = sender();
    await run(input(provider("/en/reset-password")));
    const key = (
      send.mock.calls[0]?.[0] as unknown as { idempotencyKey: string }
    ).idempotencyKey;
    expect(key).toMatch(/^password_reset:[0-9a-f]{24}$/);
    expect(key).not.toContain("TOKEN123");
  });

  it("NT-S1-57: refuses to build a link from the request's own host in production", async () => {
    const { send, run } = sender({
      publicOrigin: undefined,
      allowRequestOrigin: false,
    });
    await expect(run(input(provider("/en/reset-password")))).rejects.toThrow(
      /no public origin/,
    );
    expect(send).not.toHaveBeenCalled();
  });

  it("NT-S1-57: uses the request's host on a developer's machine, where none is configured", async () => {
    const { send, run } = sender({
      publicOrigin: undefined,
      allowRequestOrigin: true,
    });
    await run(input(provider("/en/reset-password", "http://localhost:3014")));
    expect(
      (send.mock.calls[0]?.[0] as unknown as { text: string }).text,
    ).toContain("http://localhost:3014/en/reset-password?token=TOKEN123");
  });

  it("NT-S1-57: fails loudly when there is no transport, or the provider did not send", async () => {
    await expect(
      sender({ emailTransport: undefined }).run(input(provider("/en/x"))),
    ).rejects.toThrow(/no email transport/);
    const { run } = sender({
      emailTransport: {
        send: async () => ({
          outcome: "permanent",
          providerStatus: "422",
          summary: "bad",
        }),
      },
    });
    await expect(run(input(provider("/en/x")))).rejects.toThrow(
      /was not sent: 422/,
    );
  });
});

describe("guardian alerts (RANZ-112)", () => {
  it("PS-S4-30: says the decision of a leave, and the nights it covers, in each language", () => {
    for (const locale of LOCALES) {
      const approved = renderMessage(
        "guardian_leave_alert",
        locale,
        DATA.guardian_leave_alert,
      );
      const declined = renderMessage("guardian_leave_alert", locale, {
        ...DATA.guardian_leave_alert,
        decision: "declined",
      });
      expect(approved.bodyText).not.toBe(declined.bodyText);
      expect(approved.subject).not.toBe(declined.subject);
      expect(approved.bodyText).toContain("Amal");
      expect(approved.bodyText).toMatch(/2026|٢٠٢٦/);
    }
  });

  it("PS-S4-31: names one night once, and a stretch of nights as a range", () => {
    const one = renderMessage("guardian_leave_alert", "en", {
      ...DATA.guardian_leave_alert,
      toNight: DATA.guardian_leave_alert.fromNight,
    });
    const many = renderMessage(
      "guardian_leave_alert",
      "en",
      DATA.guardian_leave_alert,
    );
    expect(one.bodyText).not.toContain("–");
    expect(many.bodyText).toContain("–");
  });

  it("PS-S4-32: never carries the reason for a leave, which is the Resident's and the desk's", () => {
    const message = renderMessage("guardian_leave_alert", "tr", {
      ...DATA.guardian_leave_alert,
      reason: "a doctor's appointment",
    } as never);
    expect(message.bodyText).not.toContain("doctor");
    expect(message.bodyHtml).not.toContain("doctor");
  });

  it("PS-S4-33: an absence names the night and tells the guardian to contact the residence", () => {
    for (const locale of LOCALES) {
      const message = renderMessage(
        "guardian_absence_alert",
        locale,
        DATA.guardian_absence_alert,
      );
      expect(message.bodyText).toContain("Amal");
      expect(message.bodyText).toMatch(/2026|٢٠٢٦/);
    }
  });

  it("PS-S4-34: an sms is the text alone, with no subject and no markup", () => {
    for (const key of [
      "guardian_leave_alert",
      "guardian_absence_alert",
    ] as const) {
      const sms = renderMessage(key, "tr", DATA[key] as never, "sms");
      expect(sms.subject).toBe("");
      expect(sms.bodyHtml).toBeNull();
      expect(sms.bodyText.length).toBeGreaterThan(20);
    }
  });

  it("PS-S4-35: a resident's name with markup in it is text, not markup", () => {
    const message = renderMessage("guardian_absence_alert", "en", {
      ...DATA.guardian_absence_alert,
      residentName: "<script>alert(1)</script>",
    });
    expect(message.bodyHtml).not.toContain("<script>");
  });
});

describe("what a guest is told about a storefront booking (SF-DEF-02)", () => {
  it.each(LOCALES)(
    "SF-DEF-02: a request is never worded as a confirmation, in %s",
    (locale) => {
      const request = renderMessage(
        "booking_request_received",
        locale,
        DATA.booking_request_received,
      );
      const confirmation = renderMessage(
        "booking_confirmation",
        locale,
        DATA.booking_confirmation,
      );
      expect(request.subject).not.toBe(confirmation.subject);
      expect(request.bodyText).not.toBe(confirmation.bodyText);
      expect(request.bodyText).toContain("RZ-2042");
    },
  );

  it("SF-DEF-02: says in English that the room is not held until the Property confirms", () => {
    expect(
      renderMessage(
        "booking_request_received",
        "en",
        DATA.booking_request_received,
      ).bodyText,
    ).toContain("not held for you until Deniz Otelleri confirms it");
  });

  it("SF-DEF-02: writes the total in the booking's currency when both halves are known, and leaves the line out when one is missing", () => {
    expect(
      renderMessage("booking_confirmation", "tr", DATA.booking_confirmation)
        .bodyText,
    ).toMatch(/Toplam[^\n]*₺\s?12\.500,00/);
    const { totalMinor: _omitted, ...withoutTotal } = DATA.booking_confirmation;
    expect(
      renderMessage("booking_confirmation", "en", withoutTotal).bodyText,
    ).not.toContain("Total");
  });
});

describe("what the people who reorder are told (INV-DEF-03)", () => {
  it.each(LOCALES)(
    "INV-DEF-03: names the item, the place and both quantities in %s",
    (locale) => {
      const text = renderMessage(
        "inventory_low_stock_alert",
        locale,
        DATA.inventory_low_stock_alert,
      ).bodyText;
      expect(text).toContain("Bath towel");
      expect(text).toContain("TWL-01");
      expect(text).toContain("Linen store");
      expect(text).toMatch(/12/);
      expect(text).toMatch(/20/);
    },
  );

  it("INV-DEF-03: writes a fractional quantity from milli-units, and a unit nobody has named as it is", () => {
    const text = renderMessage("inventory_low_stock_alert", "en", {
      ...DATA.inventory_low_stock_alert,
      uom: "sack",
      onHandMilli: 1_500,
    }).bodyText;
    expect(text).toContain("1.5 sack");
  });
});

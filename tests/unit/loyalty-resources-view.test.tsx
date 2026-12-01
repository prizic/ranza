/**
 * The Loyalty, Resources and API keys screens (blueprint 5.12, 5.19, ADR 0085).
 *
 * Verifies that:
 * - The vocabularies the screens restate are the modules', so a value added to
 *   a module is a failing test here rather than a blank label on a screen.
 * - A person who may only look is offered no control, and a manager is.
 * - A new API key's raw value is shown once and cannot be dismissed away.
 * - Every new string exists in English, Turkish and Arabic and formats at the
 *   counts where the languages differ.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider, createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ENTRY_KINDS as MODULE_ENTRY_KINDS,
  OFFER_CATEGORIES as MODULE_OFFER_CATEGORIES,
  type OrderStatus as ModuleOrderStatus,
} from "../../packages/ranza/loyalty/src";
import { API_KEY_SCOPES as MODULE_API_SCOPES } from "../../packages/ranza/integrations/src";
import {
  RESOURCE_KINDS as MODULE_RESOURCE_KINDS,
  type BookingStatus as ModuleBookingStatus,
  type ResourceStatus as ModuleResourceStatus,
} from "../../packages/ranza/resources/src";
import {
  supportedLocales,
  type SupportedLocale,
} from "../../packages/i18n/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { LoyaltyView } from "../../apps/operator-workspace/src/features/loyalty/components/loyalty-view";
import {
  ENTRY_KINDS,
  OFFER_CATEGORIES,
  ORDER_STATUSES,
  decisionsFor,
} from "../../apps/operator-workspace/src/features/loyalty/types";
import { ResourcesView } from "../../apps/operator-workspace/src/features/resources/components/resources-view";
import {
  BOOKING_STATUSES,
  RESOURCE_KINDS,
  RESOURCE_STATUSES,
} from "../../apps/operator-workspace/src/features/resources/types";
import { ApiKeysSection } from "../../apps/operator-workspace/src/features/integrations/components/api-keys-section";
import { API_SCOPES } from "../../apps/operator-workspace/src/features/integrations/types";

const createApiKeyAction = vi.fn();
vi.mock("../../apps/operator-workspace/src/server/api-key-actions", () => ({
  createApiKeyAction: (...args: unknown[]) => createApiKeyAction(...args),
  revokeApiKeyAction: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/src/server/loyalty-actions", () => ({
  saveTierAction: vi.fn(),
  removeTierAction: vi.fn(),
  recordPointsAction: vi.fn(),
  saveOfferAction: vi.fn(),
  decideOrderAction: vi.fn(),
}));
vi.mock("../../apps/operator-workspace/src/server/resources-actions", () => ({
  saveResourceAction: vi.fn(),
  bookResourceAction: vi.fn(),
  closeBookingAction: vi.fn(),
}));

const PROPERTY = "bb111111-1111-4111-8111-111111111111";
const STAY = "cc111111-1111-4111-8111-111111111111";

/** Keyed over the module's own type, so a status it gains fails to compile here. */
const MODULE_ORDER_STATUSES: Record<ModuleOrderStatus, true> = {
  requested: true,
  approved: true,
  fulfilled: true,
  declined: true,
  cancelled: true,
};
const MODULE_RESOURCE_STATUSES: Record<ModuleResourceStatus, true> = {
  active: true,
  maintenance: true,
};
const MODULE_BOOKING_STATUSES: Record<ModuleBookingStatus, true> = {
  confirmed: true,
  cancelled: true,
  completed: true,
};

describe("the restated vocabularies", () => {
  it("are the modules'", () => {
    expect([...ENTRY_KINDS]).toEqual([...MODULE_ENTRY_KINDS]);
    expect([...OFFER_CATEGORIES]).toEqual([...MODULE_OFFER_CATEGORIES]);
    expect([...RESOURCE_KINDS]).toEqual([...MODULE_RESOURCE_KINDS]);
    expect([...API_SCOPES]).toEqual([...MODULE_API_SCOPES]);
    expect([...ORDER_STATUSES].sort()).toEqual(
      Object.keys(MODULE_ORDER_STATUSES).sort(),
    );
    expect([...RESOURCE_STATUSES].sort()).toEqual(
      Object.keys(MODULE_RESOURCE_STATUSES).sort(),
    );
    expect([...BOOKING_STATUSES].sort()).toEqual(
      Object.keys(MODULE_BOOKING_STATUSES).sort(),
    );
  });

  it("offer an order only the decisions it can still take", () => {
    expect(decisionsFor("requested")).toEqual([
      "approved",
      "fulfilled",
      "declined",
    ]);
    expect(decisionsFor("approved")).toEqual(["fulfilled"]);
    for (const closed of ["fulfilled", "declined", "cancelled"] as const) {
      expect(decisionsFor(closed)).toEqual([]);
    }
  });
});

describe.each([...supportedLocales])("the new catalogues in %s", (locale) => {
  const t = createTranslator({
    locale,
    messages: messages[locale] as never,
    onError: (error) => {
      throw error;
    },
  });

  it.each([0, 1, 2, 3, 11, 100])("count strings format at %i", (count) => {
    for (const key of [
      "resources.list.count",
      "resources.bookings.count",
      "integrations.apiKeys.count",
    ] as const) {
      expect(t(key, { count })).not.toBe("");
      expect(t(key, { count })).not.toContain("{");
    }
  });

  it("names every vocabulary value", () => {
    for (const value of ENTRY_KINDS) t(`loyalty.guests.kinds.${value}`);
    for (const value of OFFER_CATEGORIES)
      t(`loyalty.offers.categories.${value}`);
    for (const value of ORDER_STATUSES) t(`loyalty.orders.status.${value}`);
    for (const value of RESOURCE_KINDS) t(`resources.list.kinds.${value}`);
    for (const value of RESOURCE_STATUSES)
      t(`resources.list.statuses.${value}`);
    for (const value of BOOKING_STATUSES)
      t(`resources.bookings.status.${value}`);
    for (const scope of API_SCOPES) {
      t(`integrations.apiKeys.scopes.${scope.replace(":", "_")}` as never);
    }
  });
});

describe("the Arabic count of resources", () => {
  it("has a word for two and for a few", () => {
    const ar = createTranslator({
      locale: "ar",
      messages: messages.ar as never,
    });
    const forms = [1, 2, 3, 11].map((count) =>
      ar("resources.list.count", { count }),
    );
    expect(new Set(forms).size).toBe(4);
  });
});

function inLocale(locale: SupportedLocale, node: React.ReactNode) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      {node}
    </NextIntlClientProvider>,
  );
}

const resourcesData = {
  resources: [
    {
      id: "r1111111-1111-4111-8111-111111111111",
      propertyId: PROPERTY,
      propertyName: "Kadıköy",
      code: "meeting-1",
      name: "Boardroom",
      resourceKind: "meeting_room" as const,
      capacity: 8,
      hourlyRateMinor: 15000,
      currency: "TRY",
      status: "active" as const,
    },
  ],
  bookings: [],
  stays: [
    { stayId: STAY, propertyId: PROPERTY, guestName: "Ayşe", unitName: "101" },
  ],
};

function resourcesView(mayBook: boolean, mayManage: boolean) {
  return (
    <ResourcesView
      aheadDays={30}
      currencyHint="TRY"
      data={resourcesData}
      locale="en"
      mayBook={mayBook}
      mayManage={mayManage}
      propertyId={PROPERTY}
      timeZone="Europe/Istanbul"
      today="2026-12-01"
    />
  );
}

describe("ResourcesView", () => {
  afterEach(cleanup);

  it("offers a person who may only look no control at all", () => {
    inLocale("en", resourcesView(false, false));
    expect(screen.getByText("Boardroom")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("form")).toBeNull();
  });

  it("offers the booking form to somebody who may book, and no resource editing", () => {
    inLocale("en", resourcesView(true, false));
    expect(
      screen.getByRole("form", { name: "Book a resource" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add a resource" })).toBeNull();
  });

  it("offers resource editing to a manager", () => {
    inLocale("en", resourcesView(false, true));
    expect(
      screen.getByRole("button", { name: "Add a resource" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Edit resource Boardroom" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("form")).toBeNull();
  });
});

const loyaltyData = {
  tiers: [],
  balances: [],
  offers: [],
  orders: [
    {
      id: "o1111111-1111-4111-8111-111111111111",
      propertyId: PROPERTY,
      stayId: STAY,
      offerId: "f1111111-1111-4111-8111-111111111111",
      offerCode: "late",
      offerTitleEn: "Late checkout",
      quantity: 1,
      totalMinor: 50000,
      currency: "TRY",
      status: "requested" as const,
      note: null,
      requestedByResident: true,
      createdAt: new Date("2026-12-01T09:00:00Z"),
      guestName: "Ayşe",
    },
  ],
};

function loyaltyView(mayManage: boolean) {
  return (
    <LoyaltyView
      capped={{ balances: false, ledger: false, orders: false }}
      chosenGuest={null}
      currencyHint="TRY"
      data={loyaltyData}
      ledger={[]}
      locale="en"
      mayManage={mayManage}
      propertyId={PROPERTY}
      query=""
      route="/en/loyalty"
    />
  );
}

describe("LoyaltyView", () => {
  afterEach(cleanup);

  it("shows a waiting order to a person who may only look, with no decision to take", () => {
    inLocale("en", loyaltyView(false));
    expect(screen.getByText("Waiting for a decision")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /approve/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /decline/i })).toBeNull();
  });

  it("offers a manager the three decisions an order can take", () => {
    inLocale("en", loyaltyView(true));
    expect(screen.getAllByRole("button", { name: /approve/i }).length).toBe(1);
    expect(screen.getAllByRole("button", { name: /decline/i }).length).toBe(1);
  });
});

describe("the new API key", () => {
  afterEach(cleanup);

  it("is shown once, and Escape does not dismiss it", async () => {
    createApiKeyAction.mockResolvedValue({
      status: "created",
      rawKey: "rk_live_" + "a".repeat(43),
      keyPrefix: "rk_live_aaaa",
    });
    inLocale(
      "en",
      <ApiKeysSection
        keys={[]}
        locale="en"
        propertyId={PROPERTY}
        timeZone="Europe/Istanbul"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Issue a key" }));
    fireEvent.change(await screen.findByLabelText("Name"), {
      target: { value: "Channel manager" },
    });
    fireEvent.click(screen.getByLabelText("Read availability"));
    fireEvent.click(screen.getByRole("button", { name: "Issue key" }));

    const raw = await screen.findByTestId("api-key-raw");
    expect(raw.textContent).toBe("rk_live_" + "a".repeat(43));

    fireEvent.keyDown(raw, { key: "Escape" });
    expect(screen.getByTestId("api-key-raw")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(screen.queryByTestId("api-key-raw")).toBeNull());
  });

  it("links the API reference and says there are no keys yet", () => {
    inLocale(
      "en",
      <ApiKeysSection
        keys={[]}
        locale="en"
        propertyId={PROPERTY}
        timeZone="Europe/Istanbul"
      />,
    );
    expect(screen.getByRole("link", { name: /API reference/ })).toHaveAttribute(
      "href",
      "/api/v1/openapi.json",
    );
    expect(screen.getByText("No API keys yet")).toBeInTheDocument();
  });
});

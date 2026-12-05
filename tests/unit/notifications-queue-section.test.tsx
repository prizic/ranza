/**
 * The undelivered-messages section of the Integrations screen (NT-DEF-06).
 *
 * Verifies that:
 * - A person who may only look is offered no retry control, and a manager is.
 * - Pressing it asks the server action for that one message, and a refusal is
 *   told in words on that row (not silently, not as a raw code).
 * - Every string exists in English, Turkish and Arabic, and the empty state
 *   does not claim a list is there.
 */
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  supportedLocales,
  type SupportedLocale,
} from "../../packages/i18n/src";
import { messages } from "../../apps/operator-workspace/src/messages";
import { NotificationsQueueSection } from "../../apps/operator-workspace/src/features/integrations/components/notifications-queue-section";

const retryNotificationAction = vi.fn();
vi.mock(
  "../../apps/operator-workspace/src/server/notification-queue-actions",
  () => ({
    retryNotificationAction: (...args: unknown[]) =>
      retryNotificationAction(...args),
  }),
);

const PROPERTY = "bb111111-1111-4111-8111-111111111111";
const MESSAGE = "d6111111-1111-4111-8111-111111111111";

const dead = {
  id: MESSAGE,
  organizationId: "a0111111-1111-4111-8111-111111111111",
  channel: "email" as const,
  recipient: "guest@example.test",
  locale: "en" as const,
  templateKey: "booking_confirmation",
  status: "dead_letter" as const,
  attempts: 5,
  maxAttempts: 5,
  nextAttemptAt: new Date("2026-12-05T10:00:00Z"),
  lastError: "provider refused the sender domain",
  sentAt: null,
  bodyRedactedAt: null,
  createdAt: new Date("2026-12-04T09:30:00Z"),
};

function show(
  locale: SupportedLocale,
  props: Partial<Parameters<typeof NotificationsQueueSection>[0]> = {},
) {
  return render(
    <NextIntlClientProvider locale={locale} messages={messages[locale]}>
      <NotificationsQueueSection
        locale={locale}
        mayRetry
        messages={[dead]}
        propertyId={PROPERTY}
        timeZone="Europe/Istanbul"
        {...props}
      />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  retryNotificationAction.mockReset();
});

describe("the undelivered messages", () => {
  it("NT-DEF-06: offers a manager one press per message, and nothing to somebody who may only look", () => {
    show("en");
    expect(
      screen.getByRole("button", { name: "Send again to guest@example.test" }),
    ).toBeTruthy();
    cleanup();
    show("en", { mayRetry: false });
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("guest@example.test")).toBeTruthy();
  });

  it("NT-DEF-06: names the message in words and keeps the address readable left to right", () => {
    show("ar");
    expect(screen.getByText("guest@example.test").getAttribute("dir")).toBe(
      "ltr",
    );
    expect(screen.getByText("تأكيد الحجز")).toBeTruthy();
  });

  it("NT-DEF-06: asks the server to send that one message again", async () => {
    retryNotificationAction.mockResolvedValue({ status: "done" });
    show("en");
    fireEvent.click(screen.getByRole("button", { name: /Send again to/ }));
    await waitFor(() =>
      expect(retryNotificationAction).toHaveBeenCalledWith(
        "en",
        PROPERTY,
        MESSAGE,
      ),
    );
  });

  it("NT-DEF-06: tells a suppressed address in words on its own row", async () => {
    retryNotificationAction.mockResolvedValue({
      status: "refused",
      reason: "suppressed",
    });
    show("en");
    fireEvent.click(screen.getByRole("button", { name: /Send again to/ }));
    expect(
      await screen.findByText(/bounced or reported a message as spam/),
    ).toBeTruthy();
  });

  it("NT-DEF-06: tells an unreachable server, not a silent button", async () => {
    retryNotificationAction.mockRejectedValue(new Error("network"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    show("en");
    fireEvent.click(screen.getByRole("button", { name: /Send again to/ }));
    expect(await screen.findByText(/Could not send it again/)).toBeTruthy();
  });

  it("NT-DEF-06: says nothing has failed, rather than drawing an empty table", () => {
    show("en", { messages: [] });
    expect(screen.getByText("Nothing has failed to send")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("NT-DEF-06: has the same keys in all three languages", () => {
    const shape = (locale: SupportedLocale) =>
      JSON.stringify(
        Object.keys(
          (
            messages[locale] as unknown as {
              integrations: { notificationQueue: Record<string, unknown> };
            }
          ).integrations.notificationQueue,
        ).sort(),
      );
    for (const locale of supportedLocales) {
      expect(shape(locale)).toBe(shape("en"));
    }
  });
});

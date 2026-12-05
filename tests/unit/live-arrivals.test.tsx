/**
 * Arrivals on a screen that stays open (CI-S3-15, ADR 0019).
 *
 * Another desk checks somebody in and this one shows it on its next read,
 * every thirty seconds, and not while the tab is hidden. Asserted by what the
 * screen fetches as time passes rather than by reading the option, so a poll
 * that stopped working for any reason goes red — not only a changed number.
 */
import { act, cleanup, render } from "@testing-library/react";
import {
  useQueryClient,
  type QueryClient,
} from "../../apps/operator-workspace/node_modules/@tanstack/react-query/build/modern/index.js";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { frontOfficeKeys } from "../../apps/operator-workspace/src/features/front-office/query-keys";
import { messages } from "../../apps/operator-workspace/src/messages";

// The table is what the rows are handed to; its own tests render it. Mocked as
// a spy so a test can read what the screen handed it.
const arrivalsTable = vi.hoisted(() => vi.fn(() => null));
vi.mock(
  "../../apps/operator-workspace/src/features/front-office/components/arrivals-table",
  () => ({ ArrivalsTable: arrivalsTable }),
);

const { QueryProvider } =
  await import("../../apps/operator-workspace/src/app/providers/query-provider");
const { Hydrated, requestQueryClient } =
  await import("../../apps/operator-workspace/src/app/providers/hydrate");
const { LiveArrivals } =
  await import("../../apps/operator-workspace/src/features/front-office/components/live-arrivals");

const scope = {
  organizationId: "org-1",
  propertyId: "dc000003-0000-4000-8000-000000000001",
  userId: "user-1",
};

let fetched: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  fetched = vi.fn(
    async () => new Response(JSON.stringify({ arrivals: [], early: [] })),
  );
  vi.stubGlobal("fetch", fetched);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderArrivals(): void {
  const prefetched = requestQueryClient();
  prefetched.setQueryData(frontOfficeKeys.arrivals(scope), []);
  prefetched.setQueryData(frontOfficeKeys.earlyArrivals(scope), []);
  render(
    <NextIntlClientProvider locale="en" messages={messages.en}>
      <QueryProvider scope={scope.userId}>
        <Hydrated client={prefetched}>
          <LiveArrivals
            allHref=""
            filter={null}
            locale="en"
            reach={{} as never}
            scope={scope}
            timeZone="Europe/Istanbul"
          />
        </Hydrated>
      </QueryProvider>
    </NextIntlClientProvider>,
  );
}

describe("the arrivals screen", () => {
  it("arrivals_are_read_again_every_30_seconds_while_visible", async () => {
    renderArrivals();
    // No visibility or focus event: only the interval can cause a read.
    await act(() => vi.advanceTimersByTimeAsync(29_000));
    expect(fetched).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    // The arrivals, and beside them the bookings the cutoff has not reached
    // (CI-S1-21): two reads on the one interval, each from its own route.
    expect(fetched).toHaveBeenCalledTimes(2);
    expect(fetched.mock.calls.map((call) => String(call[0])).sort()).toEqual([
      `/api/front-office/arrivals?property=${scope.propertyId}`,
      `/api/front-office/early-arrivals?property=${scope.propertyId}`,
    ]);
  });

  it("arrivals_are_not_polled_while_the_tab_is_hidden", async () => {
    const visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    try {
      renderArrivals();
      await act(() => vi.advanceTimersByTimeAsync(95_000));
      expect(fetched).not.toHaveBeenCalled();
    } finally {
      visibility.mockRestore();
    }
  });
});

describe("a refused poll (CI-DIFF-01, ADR 0019)", () => {
  it("a_401_clears_every_cached_tenant_query_and_the_screen_stops_showing_guests", async () => {
    const signedOut = vi.fn();
    const shown: unknown[][] = [];
    arrivalsTable.mockImplementation(
      ({ arrivals }: { arrivals: unknown[] }) => {
        shown.push(arrivals);
        return null;
      },
    );
    fetched.mockImplementation(async () => new Response("{}", { status: 401 }));

    const prefetched = requestQueryClient();
    const arrival = { reservationId: "r-1", guestName: "Ada Lovelace" };
    prefetched.setQueryData(frontOfficeKeys.arrivals(scope), [arrival]);
    let held: QueryClient | undefined;
    function Probe() {
      held = useQueryClient();
      return null;
    }
    const { findByRole, queryByTestId } = render(
      <NextIntlClientProvider locale="en" messages={messages.en}>
        <QueryProvider onSignedOut={signedOut} scope={scope.userId}>
          <Hydrated client={prefetched}>
            <Probe />
            <LiveArrivals
              allHref=""
              filter={null}
              locale="en"
              reach={{} as never}
              scope={scope}
              timeZone="Europe/Istanbul"
            />
          </Hydrated>
        </QueryProvider>
      </NextIntlClientProvider>,
    );
    // The last good rows are what a desk sees until the first refusal.
    expect(shown.at(-1)).toEqual([arrival]);
    // Some other tenant query, held for the same person on the same cache.
    held!.setQueryData(["ranza", scope.userId, "other-screen"], { guests: 3 });

    await act(() => vi.advanceTimersByTimeAsync(31_000));

    const notice = await findByRole("alert");
    expect(notice.textContent).toBe(messages.en.refusalSignedOut);
    expect(signedOut).toHaveBeenCalled();
    // The rows are gone from the screen, not merely flagged as old.
    expect(shown.at(-1)).toEqual([]);
    expect(held!.getQueryData(frontOfficeKeys.arrivals(scope))).toBeUndefined();
    // And the rest of what the cache held for this person went with them.
    expect(
      held!.getQueryData(["ranza", scope.userId, "other-screen"]),
    ).toBeUndefined();
    expect(queryByTestId("list-updated-at")).toBeNull();
  });
});

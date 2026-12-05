import {
  DistributionRefusedError,
  type ChannelCode,
  type UnitType,
} from "./contracts";
import { parseIcalBookings, type ExternalBooking } from "./ical";
import { IcalFetchError, isSafeFeedUrl } from "./ical-fetch";

export interface ChannelConnectionTarget {
  readonly channelCode: ChannelCode;
  readonly externalPropertyId: string;
  readonly feedUrl: string | null;
}

/** One availability and price figure to tell a channel, per night and unit type. */
export interface ChannelInventoryPush {
  readonly unitType: UnitType;
  readonly date: string;
  readonly availableUnits: number;
  readonly priceMinor: string | null;
  readonly stopSell: boolean;
}

/**
 * What a channel offers Ranza. Pulling is what a calendar feed can do; pushing
 * availability needs a certified partner connection, which only a real channel
 * adapter provides. An adapter that cannot push says so by not having `push`,
 * and a connection set to `two_way` against it records a failed push rather
 * than pretending.
 */
export interface ChannelAdapter {
  readonly channelCode: ChannelCode;
  pull(
    connection: ChannelConnectionTarget,
  ): Promise<readonly ExternalBooking[]>;
  push?(
    connection: ChannelConnectionTarget,
    inventory: readonly ChannelInventoryPush[],
  ): Promise<{ accepted: number }>;
}

/**
 * A calendar feed over HTTPS: bookings come in, nothing goes out.
 *
 * The host passes `createSafeIcalFetch()` in production. A feed whose address
 * the fetch refused is `feed_not_public`, which is the connection's address
 * being wrong; anything else it gave up on is `adapter_unavailable`, the feed
 * not answering. Both reach the sync log through `syncChannel`.
 */
export function createIcalFeedAdapter(deps: {
  fetch: (url: string) => Promise<{ status: number; text(): Promise<string> }>;
}): ChannelAdapter {
  return {
    channelCode: "ical_feed",
    async pull(connection) {
      if (!connection.feedUrl || !isSafeFeedUrl(connection.feedUrl)) {
        throw new DistributionRefusedError("feed_not_public");
      }
      const response = await deps
        .fetch(connection.feedUrl)
        .catch((error: unknown) => {
          throw new DistributionRefusedError(
            error instanceof IcalFetchError && error.reason === "blocked"
              ? "feed_not_public"
              : "adapter_unavailable",
            { cause: error },
          );
        });
      if (response.status !== 200) {
        throw new DistributionRefusedError("adapter_unavailable", {
          cause: new Error(`feed answered ${response.status}`),
        });
      }
      return parseIcalBookings(await response.text());
    },
  };
}

/**
 * A channel that exists only in memory, for a sandbox Property and for tests:
 * it hands back the bookings it was given and remembers every push.
 */
export function createSandboxChannelAdapter(
  channelCode: ChannelCode,
  bookings: readonly ExternalBooking[],
): ChannelAdapter & { readonly pushed: ChannelInventoryPush[] } {
  const pushed: ChannelInventoryPush[] = [];
  return {
    channelCode,
    pushed,
    pull: () => Promise.resolve(bookings),
    push(_connection, inventory) {
      pushed.push(...inventory);
      return Promise.resolve({ accepted: inventory.length });
    },
  };
}

import type { PrismaClient } from "@ranza/db";

import type { ChannelAdapter } from "./channels";

export type DistributionTransaction = Omit<
  PrismaClient,
  "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends"
>;

/** What the host provides (ADR 0006): the RLS-subject client and the channel adapters. */
export interface DistributionDeps {
  /** `ranza_app`: not an owner, no BYPASSRLS. */
  readonly db: PrismaClient;
  readonly adapters: readonly ChannelAdapter[];
  /** Told of a failure that is not the person's to fix. */
  readonly report?: (event: string, detail: Record<string, unknown>) => void;
}

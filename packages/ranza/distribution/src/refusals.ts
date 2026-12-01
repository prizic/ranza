import {
  DistributionRefusedError,
  type DistributionRefusal,
} from "./contracts";

const CODES: ReadonlyArray<readonly [string, DistributionRefusal]> = [
  ["42501", "not_permitted"],
  ["RZD01", "out_of_bounds"],
  ["RZD02", "unknown_plan"],
  ["RZD03", "channel_paused"],
  ["RZD08", "history"],
];

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const {
    meta,
    message,
    code: ownCode,
  } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
    code?: unknown;
  };
  return (
    ownCode === code ||
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

/** A refusal read from the SQLSTATE the command raised, never from its words. */
export function refusal(error: unknown): Error {
  if (error instanceof DistributionRefusedError) return error;
  for (const [code, reason] of CODES) {
    if (raised(error, code))
      return new DistributionRefusedError(reason, { cause: error });
  }
  return error instanceof Error ? error : new Error(String(error));
}

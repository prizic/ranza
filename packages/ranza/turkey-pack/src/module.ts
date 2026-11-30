import { createGib } from "./gib";
import { createKbs } from "./kbs";
import { createKvkk } from "./kvkk";
import type { TurkeyPackDeps } from "./ports";

/**
 * The Turkey regional capability pack (ADR 0083): police identity reporting
 * (KBS), e-Arsiv and e-Fatura documents (GIB) and KVKK.
 *
 * Every command runs inside the acting user's request context (ADR 0007), and
 * the functions and policies behind it ask the five gates of blueprint 3.5, so
 * nothing here asks a permission of its own except to name a refusal's reason.
 */
export function createTurkeyPackModule(deps: TurkeyPackDeps) {
  return {
    ...createKbs(deps),
    ...createGib(deps),
    ...createKvkk(deps),
  };
}

export type TurkeyPackModule = ReturnType<typeof createTurkeyPackModule>;

import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import type { HostBrand } from "@ranza/branding";
import { hostBrandOf } from "./host-brand-of";

/** The brand of the address this request arrived on; once per request. */
export const hostBrand = cache(async (): Promise<HostBrand | null> => {
  return hostBrandOf((await headers()).get("host"));
});

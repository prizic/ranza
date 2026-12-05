import "server-only";
import { headers } from "next/headers";
import { REQUEST_ID_HEADER } from "@ranza/observability";
import { clientAddress } from "../lib/client-address";
import { trustedProxyCount } from "./composition";

/** The Host header of this request, which names the storefront's address. */
export async function currentHost(): Promise<string | null> {
  return (await headers()).get("host");
}

/** The id the proxy gave this request, so the lines it writes can be read together. */
export async function currentRequestId(): Promise<string | undefined> {
  return (await headers()).get(REQUEST_ID_HEADER) ?? undefined;
}

/**
 * Who is asking, for the bucket that limits them.
 *
 * The address is the one the deployment's own reverse proxies recorded, at the
 * depth `TRUSTED_PROXY_COUNT` says (default 1, Traefik); entries to its left
 * are whatever the client claimed and are never used (`clientAddress`). With no
 * `X-Forwarded-For` every caller shares one bucket, which is the safe direction.
 * `X-Real-IP` is only believed when one proxy is trusted, since a deeper chain
 * overwrites it with the nearest hop and not the client.
 */
export async function callerAddress(): Promise<string | null> {
  const list = await headers();
  const count = trustedProxyCount();
  const forwarded = clientAddress(list.get("x-forwarded-for"), count);
  if (forwarded) return forwarded;
  return count === 1 ? list.get("x-real-ip") || null : null;
}

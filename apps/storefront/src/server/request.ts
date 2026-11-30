import "server-only";
import { headers } from "next/headers";
import { REQUEST_ID_HEADER } from "@ranza/observability";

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
 * The rightmost `X-Forwarded-For` entry is the address the reverse proxy
 * (Traefik) saw connect to it; entries to its left are whatever the client
 * claimed, so they are never used. This holds for exactly one trusted proxy in
 * front of the application, which is how it is deployed. With none, the header
 * is absent and every caller shares one bucket, which is the safe direction.
 */
export async function callerAddress(): Promise<string | null> {
  const list = await headers();
  const forwarded = list.get("x-forwarded-for");
  const last = forwarded?.split(",").at(-1)?.trim();
  return last || list.get("x-real-ip") || null;
}

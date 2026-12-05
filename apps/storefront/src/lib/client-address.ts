import { isIP } from "node:net";

/**
 * Who is asking, for the bucket that limits them (SF-DEF-06).
 *
 * `X-Forwarded-For` is a list, and every proxy that handles a request appends
 * the address of whoever connected to it. So the entries a client wrote itself
 * are on the left, and only the rightmost `trustedProxyCount` entries were
 * written by the deployment's own proxies. The client is the entry at that
 * depth: with one proxy, the last; with two (a CDN in front of Traefik), the one
 * before it. Everything left of that is whatever the caller claimed, and a
 * caller who prepends addresses to the header changes nothing about which one
 * is read.
 *
 * Null is the safe answer and is given whenever the header cannot be believed:
 * no trusted proxy at all (the whole header is the caller's), fewer entries than
 * there are proxies (a request that did not come through them), or an entry that
 * is not an address. A null caller shares one bucket with every other, which is
 * the strict direction to be wrong in.
 */
export function clientAddress(
  forwardedFor: string | null,
  trustedProxyCount: number,
): string | null {
  if (!Number.isInteger(trustedProxyCount) || trustedProxyCount < 1) {
    return null;
  }
  if (forwardedFor === null) return null;

  const entries = forwardedFor.split(",").map((entry) => entry.trim());
  if (entries.length < trustedProxyCount) return null;

  const candidate = entries[entries.length - trustedProxyCount];
  return candidate !== undefined && isIP(candidate) !== 0 ? candidate : null;
}

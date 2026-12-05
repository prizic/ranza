import { describe, expect, it } from "vitest";

import { clientAddress } from "../../apps/storefront/src/lib/client-address";

describe("clientAddress", () => {
  it("SF-DEF-06: with one proxy it is the address that proxy saw connect", () => {
    expect(clientAddress("203.0.113.9", 1)).toBe("203.0.113.9");
    expect(clientAddress("198.51.100.4, 203.0.113.9", 1)).toBe("203.0.113.9");
  });

  it("SF-DEF-06: a caller who prepends addresses to the header changes nothing", () => {
    // The client claims to be 1.1.1.1 and 2.2.2.2; Traefik appended the truth.
    expect(clientAddress("1.1.1.1, 2.2.2.2, 203.0.113.9", 1)).toBe(
      "203.0.113.9",
    );
    expect(clientAddress("::1, 203.0.113.9", 1)).toBe("203.0.113.9");
  });

  it("SF-DEF-06: with two proxies it is the entry two from the right, not the proxy's own address", () => {
    // client -> CDN -> Traefik -> app: Traefik appended the CDN, the CDN the client.
    expect(clientAddress("203.0.113.9, 198.51.100.7", 2)).toBe("203.0.113.9");
    expect(clientAddress("9.9.9.9, 203.0.113.9, 198.51.100.7", 2)).toBe(
      "203.0.113.9",
    );
  });

  it("SF-DEF-06: with the depth set too shallow it would trust the proxy, which is why the count is configured and not guessed", () => {
    expect(clientAddress("203.0.113.9, 198.51.100.7", 1)).toBe("198.51.100.7");
  });

  it("SF-DEF-06: reads an IPv6 client", () => {
    expect(clientAddress("2001:db8::1", 1)).toBe("2001:db8::1");
  });

  it("SF-DEF-06: with no trusted proxy nothing in the header is believed", () => {
    expect(clientAddress("203.0.113.9", 0)).toBeNull();
    expect(clientAddress("1.1.1.1, 203.0.113.9", 0)).toBeNull();
  });

  it("SF-DEF-06: a request that did not pass through every proxy is nobody in particular", () => {
    expect(clientAddress("203.0.113.9", 2)).toBeNull();
    expect(clientAddress(null, 1)).toBeNull();
    expect(clientAddress("", 1)).toBeNull();
  });

  it("SF-DEF-06: an entry that is not an address is nobody in particular", () => {
    expect(clientAddress("unknown", 1)).toBeNull();
    expect(clientAddress("203.0.113.9, <script>", 1)).toBeNull();
    expect(clientAddress("203.0.113.9, 999.1.1.1", 1)).toBeNull();
  });

  it("SF-DEF-06: a count that is not a positive whole number trusts nothing", () => {
    expect(clientAddress("203.0.113.9", 1.5)).toBeNull();
    expect(clientAddress("203.0.113.9", -1)).toBeNull();
    expect(clientAddress("203.0.113.9", Number.NaN)).toBeNull();
  });
});

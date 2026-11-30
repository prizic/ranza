/**
 * The QR code on the two-step setup page (OA-NB-04).
 *
 * What proves an encoder right is a decoder, and the repository takes no
 * dependency for one. So the proof was made once and is recorded here: every
 * length from 1 to 400 bytes and then every 37th to 2300 — all forty versions —
 * was rendered to pixels and read back by jsQR, an independent decoder, along
 * with an `otpauth:` link and non-ASCII text; and the check was shown to be
 * able to fail by changing the version-40 block count and by changing a mask
 * (both went red). What is asserted below is what a regression would change:
 * the geometry, the version a length lands on, and a golden code whose bytes
 * were the ones decoded.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  encodeQr,
  qrPath,
  QrTooLongError,
} from "../../apps/operator-workspace/src/lib/qr-code";

const LINK =
  "otpauth://totp/Ranza:deniz%40example.test?secret=JBSWY3DPEHPK3PXP&issuer=Ranza&algorithm=SHA1&digits=6&period=30";

const digest = (modules: boolean[][]) =>
  createHash("sha256")
    .update(
      modules.map((row) => row.map((d) => (d ? "1" : "0")).join("")).join("\n"),
    )
    .digest("hex");

describe("the QR encoder", () => {
  it("OA-NB-04: a setup link is a square of 4v+17 modules", () => {
    const code = encodeQr(LINK);
    expect(code.modules).toHaveLength(code.size);
    expect(code.modules.every((row) => row.length === code.size)).toBe(true);
    expect((code.size - 17) % 4).toBe(0);
  });

  it("OA-NB-04: the same text is always the same code", () => {
    expect(digest(encodeQr(LINK).modules)).toBe(digest(encodeQr(LINK).modules));
  });

  it("OA-NB-04: a typical link, as it was decoded, has not changed", () => {
    const code = encodeQr(LINK);
    expect(code.size).toBe(45); // version 7
    expect(digest(code.modules)).toBe(
      "1dbb9d5550e53649fab1b97efaaa5ee33e1dcee70cb832ac3fc78ef35fedfd9b",
    );
  });

  it.each([
    [1, 1],
    [14, 1],
    [15, 2],
    [26, 2],
    [27, 3],
    [213, 10],
    [214, 11],
    [2331, 40],
  ])(
    "OA-NB-04: %i bytes land on version %i, the smallest that holds them",
    (bytes, version) => {
      expect(encodeQr("a".repeat(bytes)).size).toBe(version * 4 + 17);
    },
  );

  it("OA-NB-04: counts bytes and not characters, so Turkish and Arabic fit as they are", () => {
    // Fourteen bytes at level M is version 1's whole capacity: seven two-byte letters.
    expect(encodeQr("ş".repeat(7)).size).toBe(21);
    expect(encodeQr("ş".repeat(8)).size).toBe(25);
  });

  it("OA-NB-04: refuses what version 40 cannot hold rather than drawing something wrong", () => {
    expect(() => encodeQr("a".repeat(2332))).toThrow(QrTooLongError);
  });

  it("OA-NB-04: has the three finder patterns and the fixed dark module", () => {
    const { modules, size } = encodeQr(LINK);
    const finder = (x: number, y: number) => {
      for (let dy = 0; dy < 7; dy++) {
        for (let dx = 0; dx < 7; dx++) {
          const edge = dx === 0 || dx === 6 || dy === 0 || dy === 6;
          const core = dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4;
          expect(modules[y + dy]?.[x + dx]).toBe(edge || core);
        }
      }
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);
    expect(modules[size - 8]?.[8]).toBe(true);
  });

  it("OA-NB-04: the timing patterns alternate between the finders", () => {
    const { modules, size } = encodeQr(LINK);
    for (let i = 8; i < size - 8; i++) {
      expect(modules[6]?.[i]).toBe(i % 2 === 0);
      expect(modules[i]?.[6]).toBe(i % 2 === 0);
    }
  });

  it("OA-NB-04: the path draws every dark module once, inside a quiet zone", () => {
    const code = encodeQr(LINK);
    const dark = code.modules.flat().filter(Boolean).length;
    const path = qrPath(code, 4);
    const drawn = [...path.matchAll(/h(\d+)v1/g)].reduce(
      (sum, match) => sum + Number(match[1]),
      0,
    );
    expect(drawn).toBe(dark);
    const starts = [...path.matchAll(/M(\d+) (\d+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    expect(
      Math.min(...starts.map(([x]) => x as number)),
    ).toBeGreaterThanOrEqual(4);
    expect(
      Math.min(...starts.map(([, y]) => y as number)),
    ).toBeGreaterThanOrEqual(4);
  });
});

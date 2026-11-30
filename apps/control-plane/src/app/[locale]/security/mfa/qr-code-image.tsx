"use client";

import { useMemo } from "react";
import { encodeQr, qrPath } from "../../../../lib/qr-code";

/** Modules of white round the code. A reader needs them; the spec asks for four. */
const QUIET_ZONE = 4;

/**
 * The setup link as a code an authenticator app can scan.
 *
 * Drawn here, in the browser, from the link the server already sent: the secret
 * is never handed to a third party's image service, which is what most "QR code
 * for a URL" shortcuts are. Always black on white whatever the theme, because a
 * phone's camera reads contrast and a dark theme's inverted code is one many
 * apps will not take.
 *
 * Nothing when the link cannot be encoded — which no real one comes near — so
 * the key and the link beside it remain the way in.
 */
export function QrCodeImage({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  const code = useMemo(() => {
    try {
      return encodeQr(value);
    } catch (error) {
      console.error("the setup link could not be drawn as a QR code", error);
      return null;
    }
  }, [value]);
  if (code === null) return null;

  const side = code.size + QUIET_ZONE * 2;
  return (
    <svg
      aria-label={label}
      className="mt-4 size-48 rounded-sm border border-border"
      role="img"
      shapeRendering="crispEdges"
      viewBox={`0 0 ${side} ${side}`}
    >
      <rect className="fill-white" height={side} width={side} />
      <path className="fill-black" d={qrPath(code, QUIET_ZONE)} />
    </svg>
  );
}

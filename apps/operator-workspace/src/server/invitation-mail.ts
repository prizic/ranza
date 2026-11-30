import "server-only";
import { headers } from "next/headers";

/**
 * What an invitation email reports back to the screen that made the link.
 *
 * `queued` means the message is in the queue and will be sent within seconds
 * when a provider is configured; it does not mean it was delivered, and the
 * screen words it that way. `failed` leaves the link on the screen to pass on
 * by hand, which is how every invitation worked before there was mail.
 * `no_recipient` is a Guest with no email on file.
 */
export type InvitationEmail = "queued" | "failed" | "no_recipient";

/**
 * The address people open this application at, for a link in an email.
 *
 * The configured one when there is one. Without it the address the inviter's
 * own request arrived on: the inviter is signed in and is the person on the
 * other end of that request, so it cannot be steered by a third party the way a
 * password-reset request can (which is why that one refuses to do this).
 */
export async function workspaceOrigin(): Promise<string | null> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch (error: unknown) {
      console.error("BETTER_AUTH_URL is not an address", { configured }, error);
    }
  }
  const requested = await headers();
  const host = requested.get("x-forwarded-host") ?? requested.get("host");
  if (!host) return null;
  const protocol =
    requested.get("x-forwarded-proto") ??
    (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

import { createHash } from "node:crypto";
import {
  LOCALES,
  type EmailTransport,
  type NotificationLocale,
} from "@ranza/platform-notifications";
import { renderMessage } from "./render";

/**
 * What an application does when somebody asks to reset a password.
 *
 * It is a function for an application to hand to the auth module, and it does
 * not queue. A reset is requested before anybody is signed in and before any
 * Organization is known (ADR 0005), so there is no scope to enqueue under and no
 * Staff Member the insert policy could ask about. It goes straight to a
 * transport, and a failure is the caller's to report: nothing retries it, and a
 * person who did not get the email asks again.
 */
export interface PasswordResetSenderOptions {
  /** Undefined when the deployment has no email provider and is in production. */
  emailTransport: EmailTransport | undefined;
  /** For a request that did not say which language it was made in. */
  fallbackLocale: NotificationLocale;
  expiresInMinutes: number;
  /**
   * The address people reach this application at, from the deployment's own
   * configuration. The link in the email is built on it.
   *
   * Without it the link is built on the origin the request arrived with, which
   * is whatever the requester's `Host` header said: anybody who can send that
   * header can have the email to somebody else's address point at a site of
   * their choosing, and the token with it. So that fallback is for a developer's
   * machine and is refused unless `allowRequestOrigin` says this is one.
   */
  publicOrigin: string | undefined;
  allowRequestOrigin: boolean;
}

export interface PasswordResetInput {
  email: string;
  name: string;
  token: string;
  /**
   * The auth provider's own link. Not sent: its origin says which host the
   * person asked on, and its `callbackURL` says in which language.
   */
  url: string;
}

function localeOf(url: URL, fallback: NotificationLocale): NotificationLocale {
  const path = url.searchParams.get("callbackURL") ?? "";
  const first = path.split("/").find((segment) => segment.length > 0);
  return LOCALES.find((locale) => locale === first) ?? fallback;
}

export function createPasswordResetSender(options: PasswordResetSenderOptions) {
  return async (input: PasswordResetInput): Promise<void> => {
    if (!options.emailTransport) {
      throw new Error("no email transport is configured");
    }
    const provider = new URL(input.url);
    const locale = localeOf(provider, options.fallbackLocale);
    if (!options.publicOrigin && !options.allowRequestOrigin) {
      throw new Error(
        "no public origin is configured: refusing to build a reset link from the request's own host",
      );
    }
    const origin = options.publicOrigin
      ? new URL(options.publicOrigin).origin
      : provider.origin;
    const resetUrl = `${origin}/${locale}/reset-password?token=${encodeURIComponent(input.token)}`;

    const message = renderMessage("password_reset", locale, {
      recipientName: input.name,
      resetUrl,
      expiresInMinutes: options.expiresInMinutes,
    });

    const outcome = await options.emailTransport.send({
      to: input.email,
      subject: message.subject,
      text: message.bodyText,
      html: message.bodyHtml,
      locale,
      idempotencyKey: `password_reset:${createHash("sha256").update(input.token).digest("hex").slice(0, 24)}`,
    });
    if (outcome.outcome !== "sent") {
      throw new Error(
        `the password reset email was not sent: ${outcome.providerStatus}`,
      );
    }
  };
}

import {
  invitationEmailMatches,
  invitationLink,
} from "../../../../server/portal-invitation";
import { getComposition } from "../../../../server/composition";
import { siteOrigin } from "../../../../server/site-origin";

/**
 * Where the invitation page makes a Guest's account (OA-DIFF-02, ADR 0067).
 *
 * `/api/auth/sign-up/email` is closed to the public, so this is the one way an
 * account comes into being here, and it makes one only for somebody holding a
 * link a desk issued that is still pending. The token is read the way the page
 * reads it, without a session, and a link that is spent, withdrawn or never
 * existed is refused before Better Auth hears of it.
 *
 * What follows is Better Auth's own sign-up, called on the server, so its
 * answer — the session cookie, a refused password, an address already in use,
 * the shared rate limit — reaches the form exactly as the open route's did, and
 * the form keeps reading it the way it always has. The rate limit counts this
 * request by the same path, so a token cannot be tried faster than a password.
 *
 * The address must be the Guest's own when the desk recorded one (OA-S2-17):
 * otherwise whoever holds the link could register the Guest's address before
 * the Guest does, or an address of their own in the Guest's place. A mismatch
 * is refused with EMAIL_MISMATCH before Better Auth hears of it, and the answer
 * never names the right address. The comparison is the database's, trimmed and
 * without regard to case; a Guest with no address on file may use any.
 *
 * The same two guards as `accept`: a body that is JSON, which a cross-site form
 * cannot send without a preflight, and an `Origin` that is this site.
 */

const TOKEN_MAX_LENGTH = 200;

interface SignUpBody {
  token: string;
  name: string;
  email: string;
  password: string;
}

function readBody(body: unknown): SignUpBody | null {
  if (typeof body !== "object" || body === null) return null;
  const { token, name, email, password } = body as Record<string, unknown>;
  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > TOKEN_MAX_LENGTH ||
    typeof name !== "string" ||
    typeof email !== "string" ||
    typeof password !== "string"
  ) {
    return null;
  }
  return { token, name, email, password };
}

export async function POST(request: Request): Promise<Response> {
  const origin = request.headers.get("origin");
  if (origin && origin !== siteOrigin(request)) {
    console.warn("portal_invitation.sign_up_refused", { origin });
    return new Response(null, { status: 403 });
  }
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    return new Response(null, { status: 415 });
  }

  const body = readBody(await request.json().catch(() => null));
  if (body === null) return new Response(null, { status: 400 });

  try {
    const link = await invitationLink(body.token);
    if (!link || link.state !== "pending") {
      return Response.json({ code: "INVITATION_NOT_OPEN" }, { status: 410 });
    }
    const email = body.email.trim();
    if (!(await invitationEmailMatches(body.token, email))) {
      console.warn("portal_invitation.sign_up_email_mismatch");
      return Response.json({ code: "EMAIL_MISMATCH" }, { status: 403 });
    }

    const headers = new Headers(request.headers);
    headers.set("content-type", "application/json");
    headers.delete("content-length");
    headers.delete("cookie");
    return await getComposition().auth.handler(
      new Request(new URL("/api/auth/sign-up/email", request.url), {
        method: "POST",
        headers,
        body: JSON.stringify({
          name: body.name,
          email,
          password: body.password,
        }),
      }),
    );
  } catch (error: unknown) {
    console.error("portal_invitation.sign_up_failed", error);
    return new Response(null, { status: 500 });
  }
}

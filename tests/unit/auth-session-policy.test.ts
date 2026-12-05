/**
 * What each host's session policy becomes inside Better Auth (OA-NB-03,
 * CP-NB-05): the cookie the browser is given and how long the session lives.
 *
 * Asserted on Better Auth's own resolved context — the cookie name it will
 * write and the lifetime it will stamp — rather than on the options object
 * this module passes, because an option Better Auth ignores would satisfy the
 * latter and change nothing.
 */
import { describe, expect, it } from "vitest";
import { createAuthModule } from "../../packages/auth/src";

const SECRET = "a-test-secret-that-is-long-enough-to-be-accepted-1234";

async function contextOf(
  session?: Parameters<typeof createAuthModule>[0]["session"],
) {
  const { auth } = createAuthModule({
    db: {} as never,
    secret: SECRET,
    baseURL: "http://localhost:3000",
    ...(session ? { session } : {}),
  });
  return auth.$context;
}

describe("a host's session policy", () => {
  it("OA-NB-03: the Workspace's session lasts twelve hours, refreshed after thirty minutes of use", async () => {
    const context = await contextOf({
      cookiePrefix: "ranza_ws",
      expiresInSeconds: 60 * 60 * 12,
      updateAgeSeconds: 60 * 30,
    });
    expect(context.sessionConfig.expiresIn).toBe(43_200);
    expect(context.sessionConfig.updateAge).toBe(1_800);
  });

  it("CP-NB-05: each host names its session cookie with its own prefix", async () => {
    const names = await Promise.all(
      ["ranza_ws", "ranza_gp", "ranza_cp"].map(async (cookiePrefix) => {
        const context = await contextOf({ cookiePrefix });
        return context.authCookies.sessionToken.name;
      }),
    );
    expect(names).toEqual([
      "ranza_ws.session_token",
      "ranza_gp.session_token",
      "ranza_cp.session_token",
    ]);
  });

  it("OA-NB-03: a host that sets nothing keeps Better Auth's week and its cookie name", async () => {
    const context = await contextOf();
    expect(context.sessionConfig.expiresIn).toBe(60 * 60 * 24 * 7);
    expect(context.authCookies.sessionToken.name).toBe(
      "better-auth.session_token",
    );
  });
});

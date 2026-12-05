/**
 * The three authentication controls, in the two hosts that carry them
 * (OA-DIFF-01, OA-DIFF-02, OA-DIFF-03, OA-NB-04, ADR 0067).
 *
 * The unit suites prove the policy resolver and each route with Better Auth
 * mocked. What only a real database and a real auth module can show is that the
 * hosts hand the resolved policy to the module: Better Auth enforces its rate
 * limit by default only when NODE_ENV is production, so a host that forgot to
 * say `rateLimit` would pass every unit test and never throttle anyone — the
 * state both hosts were in. And that a closed sign-up route creates no account.
 *
 * Each case rebuilds the composition, because the policy is read when it is
 * built; the connection pool of the one it replaces is left to the process.
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { createPrismaClient } from "../../packages/db/src";

// Both hosts refuse to compose without an auth secret; this suite exercises the
// authentication policy controls, so it brings a throwaway secret when none is
// exported (same convention as readiness.test.ts and control-plane.test.ts).
process.env.BETTER_AUTH_SECRET ??= "auth-hardening-suite-secret-0123456789";

vi.mock("../../apps/operator-workspace/node_modules/server-only", () => ({}));
vi.mock("../../apps/guest-portal/node_modules/server-only", () => ({}));

const workspace =
  await import("../../apps/operator-workspace/src/server/composition");
const portal = await import("../../apps/guest-portal/src/server/composition");
const workspaceAuth =
  await import("../../apps/operator-workspace/src/app/api/auth/[...all]/route");
const portalAuth =
  await import("../../apps/guest-portal/src/app/api/auth/[...all]/route");
const portalSignUp =
  await import("../../apps/guest-portal/src/app/api/portal-invitation/sign-up/route");

const owner = createPrismaClient(process.env.DIRECT_URL!);
const SHIPPED_ROLE_SCOPE = "00000000-0000-0000-0000-000000000000";
const ORG = "fc000001-0000-4000-8000-000000000001";
const PASSWORD = "correct-horse-battery-staple";

const COMPOSITIONS = ["ranzaComposition", "ranzaPortalComposition"] as const;
const POLICY_VARIABLES = [
  "NODE_ENV",
  "RANZA_ENFORCE_PRIVILEGED_MFA",
  "RANZA_DISABLE_AUTH_RATE_LIMIT",
  "ALLOW_PUBLIC_SIGNUP",
] as const;

/** Runs with exactly these policy variables, and the process's own restored. */
async function withPolicy<T>(
  policy: Partial<Record<(typeof POLICY_VARIABLES)[number], string>>,
  run: () => Promise<T>,
): Promise<T> {
  const env = process.env as Record<string, string | undefined>;
  const previous = Object.fromEntries(POLICY_VARIABLES.map((k) => [k, env[k]]));
  for (const key of POLICY_VARIABLES) delete env[key];
  Object.assign(env, policy);
  for (const key of COMPOSITIONS) {
    delete (globalThis as Record<string, unknown>)[key];
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete env[key];
      else env[key] = value;
    }
    for (const key of COMPOSITIONS) {
      delete (globalThis as Record<string, unknown>)[key];
    }
  }
}

const post = (origin: string, path: string, body: unknown, headers = {}) =>
  new Request(`${origin}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin, ...headers },
    body: JSON.stringify(body),
  });

const WORKSPACE = "http://localhost:3012";
const PORTAL = "http://localhost:3022";

const accountsNamed = async (email: string) =>
  Number(
    (
      await owner.$queryRawUnsafe<{ n: bigint }[]>(
        "select count(*) as n from public.auth_user where lower(email) = lower($1)",
        email,
      )
    )[0]!.n,
  );

const clearRateLimit = () =>
  owner.$executeRawUnsafe("delete from public.auth_rate_limit");

afterEach(clearRateLimit);
afterAll(async () => {
  await clearRateLimit();
  await owner.$disconnect();
});

describe.each([
  ["Workspace", workspace, "RANZA_ENFORCE_PRIVILEGED_MFA"],
  ["Portal", portal, "RANZA_ENFORCE_PRIVILEGED_MFA"],
] as const)(
  "the %s refuses to start with a control off in production",
  (_name, host, flag) => {
    it.each([
      [flag, "false"],
      ["RANZA_DISABLE_AUTH_RATE_LIMIT", "true"],
      ["ALLOW_PUBLIC_SIGNUP", "true"],
    ])("OA-DIFF-02: %s=%s, by name", async (name, value) => {
      await withPolicy({ NODE_ENV: "production", [name]: value }, async () => {
        await expect(host.verifyConnections()).rejects.toThrow(
          new RegExp(`${name}=${value} must not be set in production`),
        );
      });
    });

    it("OA-DIFF-02: and starts when production leaves all three alone", async () => {
      await withPolicy({ NODE_ENV: "production" }, async () => {
        await expect(host.verifyConnections()).resolves.toBeUndefined();
        expect(host.authPolicy()).toEqual({
          requirePrivilegedMfa: true,
          rateLimit: true,
          allowPublicSignup: false,
        });
      });
    });

    it("OA-DIFF-02: and a misspelt relaxation relaxes nothing", async () => {
      await withPolicy(
        {
          NODE_ENV: "test",
          ALLOW_PUBLIC_SIGNUP: "TRUE",
          RANZA_DISABLE_AUTH_RATE_LIMIT: "1",
          RANZA_ENFORCE_PRIVILEGED_MFA: "no",
        },
        async () => {
          expect(host.authPolicy()).toEqual({
            requirePrivilegedMfa: true,
            rateLimit: true,
            allowPublicSignup: false,
          });
        },
      );
    });
  },
);

describe.each([
  ["Workspace", WORKSPACE, workspaceAuth.POST, "workspace"],
  ["Portal", PORTAL, portalAuth.POST, "portal"],
] as const)("OA-DIFF-02: the %s's sign-up", (_name, origin, POST) => {
  it("answers 403 sign_up_closed, and makes no account", async () => {
    const email = `closed-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const response = await POST(
        post(origin, "/api/auth/sign-up/email", {
          email,
          password: PASSWORD,
          name: "nobody",
        }),
      );
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({
        error: "sign_up_closed",
      });
    });
    expect(await accountsNamed(email)).toBe(0);
  });

  it("is closed under every spelling the router might accept", async () => {
    await withPolicy({ NODE_ENV: "test" }, async () => {
      for (const path of [
        "/api/auth/sign-up/email/",
        "/api/auth/SIGN-UP/email",
        "/api/auth//sign-up/email",
      ]) {
        const email = `spelling-${randomUUID()}@example.test`;
        const response = await POST(
          post(origin, path, { email, password: PASSWORD, name: "nobody" }),
        );
        expect(response.status, path).toBe(403);
        expect(await accountsNamed(email), path).toBe(0);
      }
    });
  });

  it("is open when a developer says so, outside production", async () => {
    const email = `open-${randomUUID()}@example.test`;
    await withPolicy(
      { NODE_ENV: "test", ALLOW_PUBLIC_SIGNUP: "true" },
      async () => {
        const response = await POST(
          post(origin, "/api/auth/sign-up/email", {
            email,
            password: PASSWORD,
            name: "somebody",
          }),
        );
        expect(response.status).toBe(200);
      },
    );
    expect(await accountsNamed(email)).toBe(1);
  });

  it("leaves sign-in alone", async () => {
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const response = await POST(
        post(origin, "/api/auth/sign-in/email", {
          email: "nobody@example.test",
          password: "not-the-password",
        }),
      );
      expect(response.status).not.toBe(403);
    });
  });
});

/**
 * A Guest of an Organization of this file's own, and a link a desk has issued
 * for them that is pending. Written as the migration role: issuing a link is
 * the Workspace's act and what is under test is the Portal's reading of it.
 */
async function aPendingLink(
  guestEmail: string | null = null,
): Promise<{ token: string; linkId: string }> {
  const token = randomBytes(32).toString("base64url");
  const guest = randomUUID();
  const deskUser = randomUUID();
  const linkId = randomUUID();
  await owner.$executeRawUnsafe(
    `insert into public.organizations (id, name, status)
     values ($1::uuid, 'Auth Hardening Organization', 'active')
     on conflict (id) do nothing`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.users (id, email) values ($1::uuid, 'desk-' || $1 || '@example.test')`,
    deskUser,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guests (id, organization_id, full_name, email) values ($1::uuid, $2::uuid, 'Zeynep', $3)`,
    guest,
    ORG,
    guestEmail,
  );
  await owner.$executeRawUnsafe(
    `insert into public.guest_portal_invitations
       (id, organization_id, guest_id, token_hash, status, expires_at, invited_by)
     values ($1::uuid, $2::uuid, $3::uuid, $4, 'pending', now() + interval '7 days', $5::uuid)`,
    linkId,
    ORG,
    guest,
    createHash("sha256").update(token).digest("hex"),
    deskUser,
  );
  return { token, linkId };
}

describe("OA-DIFF-02: the Portal's invitation sign-up", () => {
  const signUp = (token: string, email: string) =>
    portalSignUp.POST(
      post(PORTAL, "/api/portal-invitation/sign-up", {
        token,
        name: "Zeynep",
        email,
        password: PASSWORD,
      }),
    );

  it("OA-S2-17: refuses an address that is not the Guest's, 403 EMAIL_MISMATCH, and makes no account; the Guest's own address, typed in capitals, is made", async () => {
    const recorded = `zeynep-${randomUUID()}@example.test`;
    const { token } = await aPendingLink(recorded);
    const stranger = `stranger-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const refused = await signUp(token, stranger);
      expect(refused.status).toBe(403);
      await expect(refused.json()).resolves.toEqual({ code: "EMAIL_MISMATCH" });
      expect(await accountsNamed(stranger)).toBe(0);

      const made = await signUp(token, ` ${recorded.toUpperCase()} `);
      expect(made.status).toBe(200);
    });
    expect(await accountsNamed(recorded)).toBe(1);
  });

  it("refuses a link that was never issued, 410, and makes no account", async () => {
    const email = `no-link-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const response = await signUp("never-issued", email);
      expect(response.status).toBe(410);
      await expect(response.json()).resolves.toEqual({
        code: "INVITATION_NOT_OPEN",
      });
    });
    expect(await accountsNamed(email)).toBe(0);
  });

  it("makes the account for a pending link while the public route stays closed", async () => {
    const { token } = await aPendingLink();
    const email = `invited-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const closed = await portalAuth.POST(
        post(PORTAL, "/api/auth/sign-up/email", {
          email,
          password: PASSWORD,
          name: "Zeynep",
        }),
      );
      expect(closed.status).toBe(403);
      expect(await accountsNamed(email)).toBe(0);

      const made = await signUp(token, email);
      expect(made.status).toBe(200);
      expect(made.headers.getSetCookie().join(";")).toContain("session_token");
    });
    expect(await accountsNamed(email)).toBe(1);
  });

  it("refuses a link that has been withdrawn, 410, and makes no account", async () => {
    const { token, linkId } = await aPendingLink();
    const withdrawer = randomUUID();
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1::uuid, 'withdrawer-' || $1 || '@example.test')`,
      withdrawer,
    );
    await owner.$executeRawUnsafe(
      `update public.guest_portal_invitations
          set status = 'revoked', revoked_by = $2::uuid, revoked_at = now()
        where id = $1::uuid`,
      linkId,
      withdrawer,
    );
    const email = `withdrawn-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      expect((await signUp(token, email)).status).toBe(410);
    });
    expect(await accountsNamed(email)).toBe(0);
  });

  it("is counted by the shared rate limit, as the open route's sign-up was", async () => {
    const email = `limited-${randomUUID()}@example.test`;
    await withPolicy({ NODE_ENV: "test" }, async () => {
      const seen: number[] = [];
      for (let i = 0; i < 12; i += 1) {
        const { token } = await aPendingLink();
        seen.push(
          (
            await portalSignUp.POST(
              post(
                PORTAL,
                "/api/portal-invitation/sign-up",
                { token, name: "Zeynep", email, password: PASSWORD },
                { "x-forwarded-for": "203.0.113.9" },
              ),
            )
          ).status,
        );
      }
      expect(seen).toContain(429);
    });
  });
});

/** Sign-in attempts that fail on the password, so only the limit varies. */
async function burst(
  POST: (request: Request) => Promise<Response>,
  origin: string,
  attempts: number,
): Promise<number[]> {
  const seen: number[] = [];
  for (let i = 0; i < attempts; i += 1) {
    const response = await POST(
      post(
        origin,
        "/api/auth/sign-in/email",
        { email: "rate-limit-host@example.test", password: "not-the-password" },
        { "x-forwarded-for": "203.0.113.7" },
      ),
    );
    seen.push(response.status);
  }
  return seen;
}

describe.each([
  ["Workspace", WORKSPACE, workspaceAuth.POST],
  ["Portal", PORTAL, portalAuth.POST],
] as const)("OA-DIFF-03: the %s's rate limit", (_name, origin, POST) => {
  // NODE_ENV is "test" here, which is where Better Auth's own default is OFF.
  // That the limit bites anyway is the host saying so.
  it("throttles a burst of sign-ins outside production, because the host asks for it", async () => {
    await withPolicy({ NODE_ENV: "test" }, async () => {
      expect(await burst(POST, origin, 8)).toContain(429);
    });
  });

  it("does not throttle when a developer turns it off", async () => {
    await withPolicy(
      { NODE_ENV: "test", RANZA_DISABLE_AUTH_RATE_LIMIT: "true" },
      async () => {
        expect(await burst(POST, origin, 8)).not.toContain(429);
      },
    );
  });
});

describe("OA-DIFF-01: who holds the Owner role", () => {
  const OWNER = randomUUID();
  const STAFF = randomUUID();
  const REVOKED = randomUUID();

  it("is true for an active Owner, false for staff and for a revoked Owner", async () => {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values
         ($1::uuid, 'owner-' || $1 || '@example.test'),
         ($2::uuid, 'staff-' || $2 || '@example.test'),
         ($3::uuid, 'revoked-' || $3 || '@example.test')`,
      OWNER,
      STAFF,
      REVOKED,
    );
    await owner.$executeRawUnsafe(
      `insert into public.organizations (id, name, status)
       values ($1::uuid, 'Auth Hardening Organization', 'active')
       on conflict (id) do nothing`,
      ORG,
    );
    await owner.$executeRawUnsafe(
      `insert into public.organization_memberships
         (organization_id, user_id, role, role_scope_id, access_scope, status, revoked_at)
       values ($1::uuid, $2::uuid, 'owner', $5::uuid, 'organization_wide', 'active', null),
              ($1::uuid, $3::uuid, 'manager', $5::uuid, 'organization_wide', 'active', null),
              ($1::uuid, $4::uuid, 'owner', $5::uuid, 'organization_wide', 'revoked', now())`,
      ORG,
      OWNER,
      STAFF,
      REVOKED,
      SHIPPED_ROLE_SCOPE,
    );

    await withPolicy({ NODE_ENV: "test" }, async () => {
      const { core } = workspace.getComposition();
      await expect(core.holdsOwnerRole(OWNER)).resolves.toBe(true);
      await expect(core.holdsOwnerRole(STAFF)).resolves.toBe(false);
      await expect(core.holdsOwnerRole(REVOKED)).resolves.toBe(false);
      await expect(core.holdsOwnerRole(randomUUID())).resolves.toBe(false);
    });
  });
});

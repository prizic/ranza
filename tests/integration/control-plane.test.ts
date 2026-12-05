/**
 * The Prizic Control Plane against a real database (ADR 0070).
 *
 * pgTAP (tests/database/control_plane.test.sql) proves the boundary from inside
 * the database. This proves the other half: that the module, connected as the
 * real `ranza_control_plane` role over a real pool, does what the screens will
 * ask of it — and that what it produces WORKS for the people it is for, which a
 * row-by-row check cannot say. An Organization it provisions has an Owner who
 * can accept the invitation, sign in and reach their Property; a second factor
 * it resets really lets the person sign in with a password alone and really
 * ends the session they had.
 *
 * Fixtures are never deleted: the audit trail is append-only, so an operator who
 * acted cannot be removed. Every name carries the run's own suffix, and the
 * suite refuses any database that is not local (tests/integration/local-database.ts).
 */
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { createAuthModule } from "../../packages/auth/src";
import {
  ControlPlaneError,
  assertControlPlaneRoleSafety,
  createControlPlaneModule,
} from "../../packages/ranza/control-plane/src";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";

const RUN = `${Date.now()}`;
const PASSWORD = "correct-horse-battery-staple";
const SECRET =
  process.env.BETTER_AUTH_SECRET ?? "test-secret-not-used-in-production";

const owner = createPrismaClient(process.env.DIRECT_URL!);
const controlPlaneUrl = process.env.CONTROL_PLANE_DATABASE_URL;
if (!controlPlaneUrl) {
  throw new Error(
    "CONTROL_PLANE_DATABASE_URL must be set to run control-plane.test.ts",
  );
}
const controlPlaneDb = createPrismaClient(controlPlaneUrl);
const tenantDb = createPrismaClient(process.env.DATABASE_URL!);
const authDb = createPrismaClient(process.env.AUTH_DATABASE_URL!);
const controlPlane = createControlPlaneModule({ db: controlPlaneDb });
const { auth, linkRanzaUser, linkInvitedUser, accountStatus } =
  createAuthModule({
    db: authDb,
    secret: SECRET,
  });

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

async function person(email: string): Promise<string> {
  const rows = await owner.$queryRawUnsafe<{ id: string }[]>(
    "insert into public.users (email) values ($1) returning id",
    email,
  );
  return rows[0]!.id;
}

async function operator(role: string): Promise<string> {
  const userId = await person(`cp-${role}-${RUN}@prizic.test`);
  await owner.$executeRawUnsafe(
    "insert into control_plane.operators (user_id, role) values ($1::uuid, $2)",
    userId,
    role,
  );
  return userId;
}

let admin: string;
let support: string;
let readonly: string;
let stranger: string;

beforeAll(async () => {
  [admin, support, readonly, stranger] = [
    await operator("platform_admin"),
    await operator("support_agent"),
    await operator("ops_readonly"),
    await person(`cp-stranger-${RUN}@hotel.test`),
  ];
});

afterAll(async () => {
  await Promise.all([
    owner.$disconnect(),
    controlPlaneDb.$disconnect(),
    tenantDb.$disconnect(),
    authDb.$disconnect(),
  ]);
});

async function refusal(call: () => Promise<unknown>): Promise<string> {
  try {
    await call();
  } catch (error) {
    if (error instanceof ControlPlaneError) return error.code;
    throw error;
  }
  return "not refused";
}

describe("the role behind the connection", () => {
  it("accepts ranza_control_plane, which owns nothing, bypasses nothing and holds no table", async () => {
    await expect(
      assertControlPlaneRoleSafety(
        controlPlaneDb,
        "CONTROL_PLANE_DATABASE_URL",
      ),
    ).resolves.toBeUndefined();
  });

  it("refuses the migration role, which owns the tables", async () => {
    await expect(
      assertControlPlaneRoleSafety(owner, "CONTROL_PLANE_DATABASE_URL"),
    ).rejects.toThrow(/row-level/i);
  });

  // The assertion that only this check makes: ranza_app and ranza_worker are
  // legitimately unprivileged — neither owns a table nor bypasses a policy — and
  // each would serve a Control Plane perfectly. They are refused because they
  // hold table privileges, which this role must never.
  it.each([
    ["ranza_app", process.env.DATABASE_URL!],
    ["ranza_worker", process.env.WORKER_DATABASE_URL!],
    ["ranza_auth", process.env.AUTH_DATABASE_URL!],
  ])(
    "refuses %s, which is unprivileged but holds table privileges",
    async (_, url) => {
      const other = createPrismaClient(url);
      try {
        await expect(
          assertControlPlaneRoleSafety(other, "CONTROL_PLANE_DATABASE_URL"),
        ).rejects.toThrow(/holds a privilege on/);
      } finally {
        await other.$disconnect();
      }
    },
  );

  it("is actually unable to read a credential, whatever the check says", async () => {
    await expect(
      controlPlaneDb.$queryRawUnsafe("select * from public.auth_account"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      controlPlaneDb.$queryRawUnsafe("select * from control_plane.operators"),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("who is asking", () => {
  it("knows an operator by role and a stranger by nothing", async () => {
    expect((await controlPlane.whoami(support))?.role).toBe("support_agent");
    expect(await controlPlane.whoami(stranger)).toBeNull();
  });

  it("names each refusal, and rethrows what is not one", async () => {
    expect(await refusal(() => controlPlane.listOrganizations(stranger))).toBe(
      "not_an_operator",
    );
    expect(
      await refusal(() =>
        controlPlane.setOrganizationStatus(readonly, {
          organizationId: "c1000000-0000-4000-8000-0000000000aa",
          status: "suspended",
          reason: "read only trying",
        }),
      ),
    ).toBe("role_not_permitted");
    expect(
      await refusal(() =>
        controlPlane.setOrganizationStatus(admin, {
          organizationId: "c1000000-0000-4000-8000-0000000000aa",
          status: "suspended",
          reason: "abc",
        }),
      ),
    ).toBe("reason_required");
    expect(
      await refusal(() =>
        controlPlane.setOrganizationStatus(admin, {
          organizationId: "c1000000-0000-4000-8000-0000000000aa",
          status: "suspended",
          reason: "no such organization",
        }),
      ),
    ).toBe("not_found");
    // Not a refusal of the Control Plane's: a malformed id never reaches a
    // function, and must not be worded as though it had.
    await expect(
      controlPlane.getOrganization(admin, "not-a-uuid"),
    ).rejects.not.toBeInstanceOf(ControlPlaneError);
  });
});

describe("an Organization from nothing to a working Owner", () => {
  const ownerEmail = `new-owner-${RUN}@hotel.test`;
  let organizationId: string;
  let propertyId: string;
  let ownerUserId: string;
  let token: string;

  it("is provisioned with its Property, subscription, modules, capabilities and invitation", async () => {
    const created = await controlPlane.createOrganization(admin, {
      organizationName: `Integration Hotel ${RUN}`,
      defaultLocale: "en",
      propertyName: "Main building",
      timezone: "Europe/Istanbul",
      currency: "TRY",
      subscriptionStatus: "trialing",
      entitlements: ["platform_core", "front_office"],
      capabilities: ["today", "configuration", "staff_administration"],
      ownerEmail,
      reason: "integration test provisioning",
      requestId: `req-${RUN}`,
    });
    organizationId = created.organizationId;
    propertyId = created.propertyId;
    ownerUserId = created.ownerUserId!;
    token = created.invitationToken!;

    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.invitationExpiresAt!.getTime()).toBeGreaterThan(
      Date.now() + 6 * 24 * 3600 * 1000,
    );

    const detail = await controlPlane.getOrganization(admin, organizationId);
    expect(detail).toMatchObject({
      name: `Integration Hotel ${RUN}`,
      status: "active",
      subscription: { status: "trialing" },
      staffCount: 1,
      pendingInvitations: 1,
    });
    expect(detail.properties).toHaveLength(1);
    expect(detail.entitlements.map((entry) => entry.moduleKey)).toEqual([
      "front_office",
      "platform_core",
    ]);
    expect(detail.properties[0]!.capabilities).toHaveLength(3);
  });

  it("stores only the digest of the link's secret, and the Workspace's own lookup finds it", async () => {
    const stored = await owner.$queryRawUnsafe<{ token_hash: string }[]>(
      "select token_hash from public.staff_invitations where organization_id = $1::uuid",
      organizationId,
    );
    expect(stored).toEqual([{ token_hash: sha256(token) }]);
    expect(JSON.stringify(stored)).not.toContain(token);

    const state = await owner.$queryRawUnsafe<
      { state: string; role_key: string; has_login: boolean }[]
    >("select * from app.staff_invitation_state($1)", sha256(token));
    expect(state[0]).toMatchObject({
      state: "pending",
      role_key: "owner",
      has_login: false,
    });
  });

  it("leaves an audit record that says who, why and what — and holds neither the token nor the address", async () => {
    const page = await controlPlane.listAuditRecords(readonly, {
      organizationId,
    });
    expect(page.total).toBe(1);
    const record = page.records[0]!;
    expect(record).toMatchObject({
      action: "organization.created",
      operatorUserId: admin,
      reason: "integration test provisioning",
      requestId: `req-${RUN}`,
    });
    const everything = JSON.stringify(record);
    expect(everything).not.toContain(token);
    expect(everything).not.toContain(sha256(token));
    expect(everything).not.toContain(ownerEmail);
  });

  it("gives an Owner who accepts the invitation a Property they can use, and suspension takes it away", async () => {
    // The Owner signs up through the same auth module the Workspace composes,
    // and the invitation's own function ties the login to the invited user.
    const signUp = await auth.api.signUpEmail({
      body: { email: ownerEmail, password: PASSWORD, name: "New Owner" },
    });
    await linkInvitedUser({ subject: signUp.user.id, userId: ownerUserId });
    await withOrganizationContext(tenantDb, { userId: ownerUserId }, (tx) =>
      tx.$queryRawUnsafe(
        "select * from app.accept_staff_invitation($1)",
        sha256(token),
      ),
    );

    const reach = () =>
      withOrganizationContext(tenantDb, { userId: ownerUserId }, async (tx) => {
        const properties = (await (
          tx as unknown as typeof tenantDb
        ).$queryRawUnsafe("select id from public.properties")) as {
          id: string;
        }[];
        const usable = (await (
          tx as unknown as typeof tenantDb
        ).$queryRawUnsafe(
          "select app.can_use_capability($1::uuid, 'platform_core', 'configuration') as usable",
          propertyId,
        )) as { usable: boolean }[];
        return { properties: properties.length, usable: usable[0]!.usable };
      });

    expect(await reach()).toEqual({ properties: 1, usable: true });

    const suspended = await controlPlane.setOrganizationStatus(admin, {
      organizationId,
      status: "suspended",
      reason: "integration test suspension",
    });
    expect(suspended).toEqual({
      previousStatus: "active",
      status: "suspended",
    });
    expect(await reach()).toEqual({ properties: 0, usable: false });

    await controlPlane.setOrganizationStatus(admin, {
      organizationId,
      status: "active",
      reason: "integration test reactivation",
    });
    expect(await reach()).toEqual({ properties: 1, usable: true });
  });

  it("turns a module off for the Owner when its Entitlement is revoked", async () => {
    await controlPlane.updateSubscription(admin, {
      organizationId,
      subscriptionStatus: "active",
      entitlements: { platform_core: "revoked" },
      reason: "integration test downgrade",
    });
    const usable = await withOrganizationContext(
      tenantDb,
      { userId: ownerUserId },
      async (tx) =>
        (
          (await (tx as unknown as typeof tenantDb).$queryRawUnsafe(
            "select app.can_use_capability($1::uuid, 'platform_core', 'configuration') as usable",
            propertyId,
          )) as { usable: boolean }[]
        )[0]!.usable,
    );
    expect(usable).toBe(false);
    expect(
      await refusal(() =>
        controlPlane.updateSubscription(admin, {
          organizationId,
          entitlements: { platform_core: "revoked" },
          reason: "asking again for the same",
        }),
      ),
    ).toBe("conflict");
  });
});

describe("a second factor, reset", () => {
  const email = `locked-out-${RUN}@hotel.test`;
  let jar: Record<string, string> = {};

  async function post(path: string, body: unknown) {
    const cookie = Object.entries(jar)
      .map(([name, value]) => `${name}=${value}`)
      .join("; ");
    const response = await auth.handler(
      new Request(`http://localhost/api/auth${path}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(cookie ? { cookie } : {}),
        },
        body: JSON.stringify(body),
      }),
    );
    for (const raw of response.headers.getSetCookie()) {
      const pair = raw.split(";")[0] ?? "";
      const split = pair.indexOf("=");
      if (split < 0) continue;
      const name = pair.slice(0, split);
      const value = pair.slice(split + 1);
      if (value === "") delete jar[name];
      else jar[name] = value;
    }
    return {
      status: response.status,
      body: (await response.json().catch(() => null)) as Record<
        string,
        unknown
      > | null,
    };
  }

  async function sessionFor(cookie: Record<string, string>) {
    return auth.api.getSession({
      headers: new Headers({
        cookie: Object.entries(cookie)
          .map(([name, value]) => `${name}=${value}`)
          .join("; "),
      }),
    });
  }

  it("lets the person sign in with a password alone, and ends the session they had", async () => {
    const signUp = await post("/sign-up/email", {
      email,
      password: PASSWORD,
      name: "Locked Out",
    });
    expect(signUp.status).toBe(200);
    const accountId = String((signUp.body?.user as { id: string }).id);
    const userId = await linkRanzaUser({ subject: accountId, email });

    const enable = await post("/two-factor/enable", { password: PASSWORD });
    const encoded = new URL(String(enable.body?.totpURI)).searchParams.get(
      "secret",
    )!;
    const totp = createOTP(new TextDecoder().decode(base32.decode(encoded)));
    expect(
      (await post("/two-factor/verify-totp", { code: await totp.totp() }))
        .status,
    ).toBe(200);

    const signedIn = { ...jar };
    expect(await sessionFor(signedIn)).not.toBeNull();

    // With the factor on, a password alone is not a session.
    jar = {};
    const challenged = await post("/sign-in/email", {
      email,
      password: PASSWORD,
    });
    expect(challenged.body).toMatchObject({ twoFactorRedirect: true });

    const found = await controlPlane.lookupUser(
      support,
      ` ${email.toUpperCase()} `,
    );
    expect(found).toMatchObject({
      userId,
      hasLogin: true,
      twoFactorEnabled: true,
      isOperator: false,
    });

    const reset = await controlPlane.resetUserMfa(support, {
      targetUserId: userId,
      reason: "lost phone, identity confirmed by video, integration test",
    });
    expect(reset.factorsRemoved).toBe(1);
    expect(reset.sessionsRevoked).toBeGreaterThanOrEqual(1);

    // The session the person had is dead, whatever cookie they still hold.
    expect(await sessionFor(signedIn)).toBeNull();

    // And a password alone is a session again, which the host then sends to enrol.
    jar = {};
    const again = await post("/sign-in/email", { email, password: PASSWORD });
    expect(again.status).toBe(200);
    expect(again.body).not.toHaveProperty("twoFactorRedirect");
    expect(
      (await controlPlane.lookupUser(support, email))?.twoFactorEnabled,
    ).toBe(false);

    expect(
      await refusal(() =>
        controlPlane.resetUserMfa(support, {
          targetUserId: userId,
          reason: "resetting what is already reset",
        }),
      ),
    ).toBe("conflict");

    // The record exists, and carries no secret.
    const trail = await controlPlane.listAuditRecords(readonly, {
      action: "user.mfa_reset",
      operatorUserId: support,
    });
    expect(trail.total).toBe(1);
    expect(trail.records[0]!.targetId).toBe(userId);
  });

  it("OA-S1-24: a suspension ends every session at once, a new sign-in is told it is suspended, and a reactivation restores it", async () => {
    const suspendedEmail = `suspended-${RUN}@hotel.test`;
    jar = {};
    const signUp = await post("/sign-up/email", {
      email: suspendedEmail,
      password: PASSWORD,
      name: "Suspended Person",
    });
    expect(signUp.status).toBe(200);
    const accountId = String((signUp.body?.user as { id: string }).id);
    const userId = await linkRanzaUser({
      subject: accountId,
      email: suspendedEmail,
    });
    const signedIn = { ...jar };
    expect(await sessionFor(signedIn)).not.toBeNull();

    expect(
      await refusal(() =>
        controlPlane.setUserStatus(support, {
          targetUserId: userId,
          status: "suspended",
          reason: "support may not suspend anybody",
        }),
      ),
    ).toBe("role_not_permitted");

    const suspended = await controlPlane.setUserStatus(admin, {
      targetUserId: userId,
      status: "suspended",
      reason: "reported compromised by their Organization, integration test",
    });
    expect(suspended).toEqual({
      userId,
      status: "suspended",
      sessionsRevoked: 1,
    });
    // The cookie they still hold is dead, not merely ignored.
    expect(await sessionFor(signedIn)).toBeNull();
    expect(await accountStatus(userId)).toBe("suspended");

    // Better Auth knows nothing of the suspension and signs them in again;
    // the hosts read the status and hold them on the suspended screen.
    jar = {};
    expect(
      (
        await post("/sign-in/email", {
          email: suspendedEmail,
          password: PASSWORD,
        })
      ).status,
    ).toBe(200);
    expect(await accountStatus(userId)).toBe("suspended");

    expect(
      await refusal(() =>
        controlPlane.setUserStatus(admin, {
          targetUserId: admin,
          status: "suspended",
          reason: "suspending my own account",
        }),
      ),
    ).toBe("conflict");

    const reactivated = await controlPlane.setUserStatus(admin, {
      targetUserId: userId,
      status: "active",
      reason: "Organization confirmed the account is theirs again",
    });
    expect(reactivated).toEqual({
      userId,
      status: "active",
      sessionsRevoked: 0,
    });
    expect(await accountStatus(userId)).toBe("active");

    const trail = await controlPlane.listAuditRecords(readonly, {
      operatorUserId: admin,
    });
    expect(
      trail.records
        .filter((record) => record.targetId === userId)
        .map((record) => record.action)
        .sort(),
    ).toEqual(["user.reactivated", "user.suspended"]);
  });

  it("will not let an operator reset their own", async () => {
    expect(
      await refusal(() =>
        controlPlane.resetUserMfa(admin, {
          targetUserId: admin,
          reason: "resetting my own factor",
        }),
      ),
    ).toBe("conflict");
  });
});

describe("dead letters", () => {
  it("lists what the queue gave up on, shows its shape and not its values, and replays it once", async () => {
    const organizationId = (
      await owner.$queryRawUnsafe<{ id: string }[]>(
        "select id from public.organizations where name = $1",
        `Integration Hotel ${RUN}`,
      )
    )[0]!.id;
    const dead = (
      await owner.$queryRawUnsafe<{ id: string }[]>(
        `insert into outbox.events
           (organization_id, event_type, payload, attempts, last_error, dead_at)
         values ($1::uuid, 'stay.checked_in', '{"stayId":"a","note":"VISIBLE-ONLY-AS-A-KEY"}',
                 6, 'handler exploded', now())
         returning id`,
        organizationId,
      )
    )[0]!.id;

    const page = await controlPlane.listDeadLetters(readonly);
    const entry = page.deadLetters.find((letter) => letter.eventId === dead)!;
    expect(entry).toMatchObject({
      eventType: "stay.checked_in",
      attempts: 6,
      lastError: "handler exploded",
      payloadKeys: ["note", "stayId"],
    });
    expect(JSON.stringify(page)).not.toContain("VISIBLE-ONLY-AS-A-KEY");
    expect(
      (await controlPlane.platformHealth(readonly)).deadLetters,
    ).toBeGreaterThanOrEqual(1);

    expect(
      await refusal(() =>
        controlPlane.replayDeadLetter(readonly, {
          eventId: dead,
          reason: "read only trying",
        }),
      ),
    ).toBe("role_not_permitted");

    await controlPlane.replayDeadLetter(support, {
      eventId: dead,
      reason: "handler fixed in the last release",
    });
    const after = await owner.$queryRawUnsafe<
      { dead_at: Date | null; attempts: number }[]
    >("select dead_at, attempts from outbox.events where id = $1::uuid", dead);
    expect(after[0]).toEqual({ dead_at: null, attempts: 0 });

    // A second replay has nothing to replay: the event is live again.
    expect(
      await refusal(() =>
        controlPlane.replayDeadLetter(support, {
          eventId: dead,
          reason: "replaying what is already live",
        }),
      ),
    ).toBe("not_found");
  });
});

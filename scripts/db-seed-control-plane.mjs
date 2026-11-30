// Makes a Prizic operator you can sign in to the Control Plane as, on the local
// database.
//
// An operator is not made by signing up and never will be: they are a row in
// control_plane.operators for a person who already has a login, put there by
// somebody with database access (ADR 0070). This script is that somebody, for a
// developer's own machine. It never touches a hosted database — the same
// parsed-host check the other seeds use refuses one — and on a hosted one the
// first operator is added by the SQL in docs/runbooks/supabase-setup.md.
//
// The login is made through the running Control Plane's own sign-up route, which
// is closed unless the app was started with ALLOW_PUBLIC_SIGNUP=true (ADR 0067),
// and the Ranza user and its provider-subject mapping are written here in SQL.
// That is the one place the mapping is written outside the auth module, and it
// is deliberate: the Control Plane resolves a session to a Ranza user and never
// creates one, so a stranger who signs in is nobody, and the person who makes an
// operator is the one who makes the user.
//
// Running it twice changes nothing.
import { spawnSync } from "node:child_process";

import {
  requireLocalDatabase,
  withoutConnectionOverrides,
} from "./local-url.mjs";

const DATABASE =
  process.env.DIRECT_URL ?? "postgresql://ranza:ranza@localhost:54322/ranza";
const APP = process.env.CONTROL_PLANE_URL ?? "http://localhost:3002";

const EMAIL = process.env.OPERATOR_EMAIL ?? "operator@prizic.test";
const PASSWORD = "correct-horse-battery-staple";
const ROLE = process.env.OPERATOR_ROLE ?? "platform_admin";

requireLocalDatabase(DATABASE, {
  name: "db:seed:control-plane's database URL",
  because:
    "this writes an operator with a known password, who can suspend any\n" +
    "Organization in the database it is run against.",
});

if (!/^[a-z_]+$/.test(ROLE) || !/^[^'\\\s]+@[^'\\\s]+$/.test(EMAIL)) {
  console.error("OPERATOR_ROLE or OPERATOR_EMAIL is not usable.");
  process.exit(1);
}

function psql(sql) {
  const result = spawnSync(
    "psql",
    [DATABASE, "-v", "ON_ERROR_STOP=1", "-q", "-t", "-A", "-c", sql],
    { encoding: "utf8", env: withoutConnectionOverrides() },
  );
  if (result.status !== 0) {
    console.error(result.stderr.trim());
    process.exit(1);
  }
  return result.stdout.trim();
}

const subjectOf = () =>
  psql(
    `select id from public.auth_user where lower(email) = lower('${EMAIL}')`,
  );

async function signUp() {
  let response;
  try {
    response = await fetch(`${APP}/api/auth/sign-up/email`, {
      method: "POST",
      // Better Auth refuses a request with no Origin, which is its CSRF guard.
      headers: { "content-type": "application/json", origin: APP },
      body: JSON.stringify({
        email: EMAIL,
        password: PASSWORD,
        name: "Operator",
      }),
    });
  } catch (error) {
    console.error(
      `Could not reach ${APP}. Start the Control Plane first: pnpm --filter @ranza/control-plane-app dev`,
      error.message,
    );
    process.exit(1);
  }
  if (response.status === 403) {
    console.error(
      "The Control Plane refused to make the login: public sign-up is closed.\n" +
        "Start it with ALLOW_PUBLIC_SIGNUP=true for this one run.",
    );
    process.exit(1);
  }
  if (!response.ok) {
    console.error(
      `Sign-up failed: ${response.status} ${await response.text()}`,
    );
    process.exit(1);
  }
}

if (!subjectOf()) await signUp();
const subject = subjectOf();
if (!subject) {
  console.error(
    "The login was not created. Is the app pointed at this database?",
  );
  process.exit(1);
}

const created = psql(`
  with person as (
    insert into public.users (email) values ('${EMAIL}')
    on conflict ((lower(email))) do update set email = public.users.email
    returning id
  ), identity as (
    insert into public.auth_identities (user_id, issuer, subject)
    select id, 'better-auth', '${subject}' from person
    on conflict (issuer, subject) do nothing
  ), operator as (
    insert into control_plane.operators (user_id, role)
    select id, '${ROLE}' from person
    on conflict (user_id) do nothing
    returning id, user_id
  ), recorded as (
    insert into control_plane.audit_records
      (operator_id, operator_user_id, action, target_type, target_id, reason)
    select id, user_id, 'operator.bootstrapped', 'operator', id,
           'Bootstrapped by db:seed:control-plane on a local database'
    from operator
  )
  select count(*) from operator
`);

console.log(
  created === "1"
    ? `Operator ${EMAIL} (${ROLE}) created. Sign in at ${APP}/en/sign-in with the password in this script.`
    : `Operator ${EMAIL} already exists; nothing changed.`,
);

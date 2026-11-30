# Control Plane: sabotage record

A passing security test proves nothing until it has been seen to fail. Each row
below is one deliberate breakage of the thing a suite claims to guard, with the
assertions that went red. After every row the breakage was undone and the suite
returned to green. The pgTAP suite is `tests/database/control_plane.test.sql`
(145 assertions); numbers are its assertion numbers.

Each sabotage script printed the new definition, grant or trigger state before
the suite ran, so a red result is a result about the change and not about a
script that failed to apply.

## Database

| #   | Breakage                                                   | Went red                              |
| --- | ---------------------------------------------------------- | ------------------------------------- |
| s01 | `ranza_control_plane` granted SELECT on `auth_two_factor`  | 4, 22                                 |
| s02 | a helper function left executable by PUBLIC                | 5, 6, 13, 29                          |
| s03 | `ranza_app` granted USAGE on the schema                    | 10                                    |
| s04 | the append-only trigger dropped                            | 32, 33, 34                            |
| s05 | `require_operator` stops refusing a suspended person       | 54, 55 and the assertions that follow |
| s06 | the role check removed                                     | 58 onward                             |
| s07 | MFA reset keeps the person's sessions                      | 125, 127                              |
| s08 | the reason made optional                                   | 70, 71                                |
| s09 | a person may reset their own second factor                 | 117                                   |
| s10 | a support agent may reset an operator                      | 118, 131                              |
| s11 | `ranza_control_plane` granted SELECT on `operators`        | 4, 27                                 |
| s12 | an unlisted function left at the PUBLIC default            | 5, 8, 13                              |
| s13 | direct EXECUTE on `outbox.replay_dead_letter` for the role | 7                                     |
| s14 | the audit write made a no-op                               | 12 assertions                         |
| s15 | the TRUNCATE trigger disabled                              | 35                                    |

## Integration (`tests/integration/control-plane.test.ts`, 16 tests)

| Breakage                                                     | Went red                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `GRANT SELECT ON public.auth_account TO ranza_control_plane` | 2: the role-safety check accepted the role, and a credential read worked |

Revoked afterwards: 16 of 16 green.

## Unit (`tests/unit/control-plane-app.test.ts`)

| Breakage                                                    | Went red                                                |
| ----------------------------------------------------------- | ------------------------------------------------------- |
| the label for `organization.suspended` removed from the map | "a label for every audit action the database can write" |
| one Turkish message removed                                 | "the same set in Turkish, English and Arabic"           |

Restored afterwards; 7 of 7 green. The pages-set-their-locale scan now includes
the Control Plane's pages and layouts.

## Assertions made relative to a baseline

Two assertions (76, 141) first assumed an empty audit table and failed on a
database that already held operator history, which is every database but a
fresh one. They now compare against a baseline captured at the top of the
suite, so the suite can be run against a developer's or the hosted database.

Seen failing after the rewrite: a scratch copy with the baselines skewed
(`cp.baseline_acts` to -1, `cp.baseline_resets` to 5) made exactly 76 and 141
fail; the unmodified suite reports no failure on a database with operator
history in it.

## Browser

Run against `next dev` on `http://localhost:3051` with a seeded `platform_admin`,
and against the standalone production build for health, readiness and shutdown.
No Playwright spec is committed: this record is the evidence, and a committed
spec is a proposal in ADR 0070.

| Claim                                                                    | Result                                                                                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------- |
| signed-out visitor is redirected to sign-in                              | yes                                                                                                                                 |
| operator without a second factor is forced to `/security/mfa`            | yes; enrolment with a TOTP lands on the overview                                                                                    |
| a signed-in non-operator gets HTTP 403 on every console page and MFA     | yes (overview, organizations, support, audit, security/mfa)                                                                         |
| create Organization shows the invitation link once, with a copy button   | yes; the audit record holds neither the token nor the address                                                                       |
| subscription save sends only what changed, with a summary in the dialog  | yes: one module and one capability; record holds exactly those                                                                      |
| a four-character reason is refused in place                              | yes; the text typed is kept                                                                                                         |
| suspend, with the consequence stated before the reason is asked          | yes; the page shows Suspended and offers Reactivate                                                                                 |
| MFA reset needs the identity box; result message stays after the refresh | yes (a defect was found and fixed here: the refresh used to remove the message)                                                     |
| dead letter shows shape only; replay resets attempts and records it      | yes                                                                                                                                 |
| audit trail filters by Organization and shows before and after           | yes                                                                                                                                 |
| readiness: with `ranza_control_plane` set NOLOGIN and its backends ended | `/api/ready` answers 503 (`controlPlaneDb` failed, `authDb` ok) while `/api/health` stays 200; 200 again after the role is restored |
| `ops_readonly` has no create, suspend, save or replay, no Support rail   | yes; Support itself answers 403                                                                                                     |
| Arabic mirrors, Turkish and Arabic set `lang` and `dir`                  | yes                                                                                                                                 |
| production build: `/api/ready` probes both roles, security headers, id   | yes                                                                                                                                 |
| SIGTERM logs `process.stopping` and `process.stopped` and exits          | yes                                                                                                                                 |

Re-run after the operating-model removal and the database rebuild: sign-in,
the forced enrolment, and the create flow (one Property on the column default,
one invitation, no address or token in the audit record, link shown once).
The other browser rows above were run before that change and were not repeated;
the changes since do not touch them, but they were not re-observed.

Not verified: the Docker image build. Both attempts failed inside the Docker
daemon (`mkdir /var/lib/docker/tmp/...: input/output error`) after the disk
filled, so no image was built; that run did find and fix a real bug, the
Dockerfile building `@ranza/control-plane` (the module) instead of
`@ranza/control-plane-app`. Turkish screens were checked for `lang`/`dir` and
by the key-parity unit test, not read page by page.

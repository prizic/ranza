# Sabotage record: loyalty, add-ons, bookable resources, the public API and encrypted webhook secrets (Lane 5D)

A security test proves nothing until it has been seen to fail (AGENTS.md, "Testing security claims"). Each row is one break made to the real lane database inside a transaction that is never committed, `tests/database/loyalty_resources_and_api.test.sql` run against it, and the assertions that went red. Before a red was believed, the object that was changed was printed: a function break replaces text in `pg_get_functiondef()` and refuses to run unless the text changed, and a grant or constraint break lists the catalogue before the suite ran. The ids are the rows of [`edge-cases.csv`](edge-cases.csv).

The pgTAP breaks were produced on 2026-12-01 against a database built from this branch's migrations, after the suite's last edit (221 assertions). The suite is run with the break applied in the same session, so a red that appears only because the break made the fixtures collide would show as an error and not as a `not ok`; none of the rows below is that.

## The database (`loyalty_resources_and_api.test.sql`)

|   # | Break                                                                  | What was printed first                                 | Red assertions                                                                             |
| --: | ---------------------------------------------------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
|   1 | both ledger history triggers dropped                                   | the trigger list of the ledger, now empty              | LY-S1-23, LY-S1-24, LY-S1-25                                                               |
|   2 | `ranza_app` granted insert and update on the ledger                    | the grants: INSERT, SELECT, UPDATE                     | LY-S1-22b (and no other: see below)                                                        |
|   3 | the "balance below zero" check removed from `loyalty_record_points`    | the changed line: `... and false then`                 | LY-S1-14, LY-S1-15, LY-S1-19, LY-S1-20, LY-S1-21, LY-S1-25                                 |
|   4 | the exclusion constraint on bookings dropped                           | the constraint list of `resource_bookings`, without it | LY-S3-07, LY-S3-20, LY-S4-45                                                               |
|   5 | `select (key_hash)` granted to `ranza_app`                             | the column grants, now naming `key_hash`               | LY-S4-06                                                                                   |
|   6 | the hash-format check dropped (a raw key may be stored)                | the constraint list of `public_api_keys`, without it   | LY-S4-03                                                                                   |
|   7 | thirty writes a minute raised to three thousand                        | the changed line: `when 'write' then 3000 ...`         | LY-S4-21                                                                                   |
|   8 | a repeated decision no longer answers with the order (`if false then`) | the changed line                                       | the suite stops at the second approval, which now raises RZY05: LY-S2-09 cannot be reached |
|   9 | membership of the Organization no longer asked by `loyalty_reaches`    | the changed line: `and true`                           | none: see below                                                                            |
|  10 | the Property capability no longer asked by `loyalty_reaches`           | the changed line: `else true`                          | LY-S2-02 (the suite then stops on a duplicate order key)                                   |
|  11 | the Property capability no longer asked by `resources_reaches`         | the changed line: `and true;`                          | LY-S3-30, LY-S3-31, LY-S3-32, LY-S4-45                                                     |
|  12 | the key's Properties no longer scoped to its Organization              | the changed line: `where true`                         | LY-S4-30                                                                                   |
|  13 | `audit_and_publish` no longer writes the audit record                  | the removed insert                                     | LY-S2-10, LY-S2-24, LY-S2-31                                                               |
|  14 | `audit_and_publish` no longer publishes the event                      | the changed line: `if false then`                      | LY-S2-10, LY-S2-24                                                                         |

### The two rows that were not red, and what they found

**Row 2 first went green.** Granting `insert, update` on the ledger to `ranza_app` failed nothing. `LY-S1-22` ("the runtime role cannot write the ledger directly") passed for a different reason than its name: the table has row-level security and no write policy, so a forged entry is refused with `42501` whether or not the grant exists. The grant and the policy are two guarantees and only one was being asked. A policy is a thing somebody adds in a later migration without thinking about the ledger; a grant is what the next person reads. `LY-S1-22b` now reads `information_schema.table_privileges` and asserts `ranza_app` holds no `INSERT`, `UPDATE`, `DELETE` or `TRUNCATE` on the table, and goes red under this break. It is the only assertion that does.

**Row 9 stays green and is recorded as such.** `loyalty_reaches` asks `p_organization_id in (select app.accessible_organization_ids())` and then `app.has_organization_permission(...)`. The second already requires an active membership of the same Organization, so the first is implied by it: deleting it fails nothing, and no input makes the two disagree. This is the same shape as RG-S1-17 in `app.guest_stay_summary()`, and for the same reason it stays: the clause is there so that a future change to `has_organization_permission` (to let a role scope be inherited, say) cannot widen the loyalty reach by accident. It is untested because it cannot be tested from outside; the reason that binds is the permission check. No assertion was invented to make it look covered.

### Row 8 and row 10 stop the suite

Both are reds, not silences: in row 8 the repeat of an approval now raises, which stops the file at that statement, so every assertion after it in that block goes unreported (fewer failures than exist, which is the wrong direction to be wrong in, and the reason the failing id is the first one listed rather than a count). Row 10 reports `LY-S2-02` and then stops on a duplicate order key, because with the gate gone the Property that should list nothing lists its offers and a later fixture collides.

## The module and the integration suite

|   # | Break                                                                                                                                                         | Red                                                                                                                                                                                                                                                                                                                                              |
| --: | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
|  15 | `decryptWebhookSecret` returns the stored text when authentication fails (`return stored;`)                                                                   | `webhook-secret-encryption.test.ts`: refuses the wrong key; fails cleanly when the ciphertext, the tag and the IV were altered; carries no secret, key or ciphertext in the error; refuses a key that is not 32 bytes. `loyalty-resources-api.test.ts`: LY-S5-05, LY-S5-06. 6 + 2 red. The diff printed before the run was the one changed line. |
|  16 | `delete_loyalty_tier`, `resident_cancel_upsell` and `set_resource_booking_status` run through `$queryRaw` again (the diff of three changed lines was printed) | `loyalty-resources-api.test.ts`: LY-S1-09 and LY-S3-09 red, 16 of 18 green. `revokeApiKey` through `$queryRaw` was observed red the same way before the fix (LY-S4-14), when the defect was found. Calling a void-returning definer with `$queryRaw` fails against a real Prisma connection.                                                     |
|  17 | an offer category in the module list that the database check does not accept (`transfer` put back to `transport`; the diff of the list was printed)           | `loyalty-resources-api.test.ts`: LY-S2-33 red, 18 of 19 green. LY-S3-33 asserts the same for resource kinds by the same mechanism and was not broken separately.                                                                                                                                                                                 |

Row 16 is a defect the pgTAP suite could not have found: it ran every command as SQL, where a void result is nothing. Only a real Prisma connection shows it, which is why those commands have integration tests and not only database ones.

## Defects found after the tests were green

Reviewing the interface that was built on top of the modules found three defects that no earlier test could reach, and each now has a test or a check that fails without its fix:

- **The offer categories and the resource kinds in the TypeScript layer were not the database's.** The module, the screens and their drift test agreed with one another (`transport`, `court`) and disagreed with the `check` constraints (`transfer`, `upgrade`, `spa`, `workspace`), so choosing Transport or Court on the screen would have been refused by the database. A test that compares two copies of a list proves they match, not that they are right. LY-S2-33 and LY-S3-33 read the constraint itself.
- **The Portal Add-ons page passed a function from a server component to a client component**, which React refuses; the page failed to render. Found by the Playwright spec (LY-S7-05), invisible to typecheck and to every unit test.
- **A refusal shape was wrong in the integration test fixtures** (see row 16's neighbour: `$queryRaw` on void functions), found by running against a real connection.

## What was not sabotaged, and why

- The two-connection races (`LY-S1-26`, `LY-S3-22`) are proved by the integration suite, which fails if the lock or the constraint is absent (row 4 turns `LY-S3-07` and `LY-S3-20` red and removes the thing `LY-S3-22` relies on); the race itself was not re-run with the lock removed.
- The Playwright spec (`LY-S7-*`) proves the screens, not the boundary; no boundary is asserted there that the rows above do not already break.

# Sabotage record: webhook key rotation, endpoint editing and the subscription gate (Station 6B, ADR 0086)

A security test proves nothing until it has been seen to fail (AGENTS.md, "Testing security claims"). Each row below is one break made to a private, throwaway PostgreSQL 17 cluster inside a transaction that is never committed, [`tests/database/webhook_keyring_and_rotation.test.sql`](../../../tests/database/webhook_keyring_and_rotation.test.sql) run against it, and the assertions that went red. A function break replaces text in `pg_get_functiondef()` and refuses to run unless the text changed; a grant or index break is a statement run in the same transaction, so the catalogue the suite reads is the broken one.

Produced on 2026-12-05 against the suite at 83 assertions, run from a script that applies one break, runs the suite, and rolls back. The suite passes 83 of 83 unbroken. It was not run against the shared development database or the hosted one: the coordinator owns those, and `db:test` against Supabase is still to do (CLAUDE.md, "Testing security claims").

| #   | Break                                                  |   Red assertions |
| --- | ------------------------------------------------------ | ---------------: |
| 1   | rotating keeps no previous secret                      | error, see below |
| 2   | rotating has no permission gate                        |               10 |
| 3   | editing has no permission gate                         |                6 |
| 4   | editing accepts another Organization's Property        |                3 |
| 5   | queueing ignores the endpoint's Property               |                4 |
| 6   | queueing ignores the switched-off flag                 |                6 |
| 7   | queueing ignores the subscription gate                 |                6 |
| 8   | the due list ignores the subscription gate             |                3 |
| 9   | the due list ignores the switched-off flag             |                3 |
| 10  | leasing ignores the subscription gate                  |                4 |
| 11  | leasing ignores the switched-off flag                  |                4 |
| 12  | the previous secret never expires                      |                3 |
| 13  | the previous secret is handed out without the lease    |                3 |
| 14  | the rewrite has no compare-and-swap on the secret      |                3 |
| 15  | the rewrite crosses Organizations                      |                4 |
| 16  | the stale-secret list crosses Organizations            |                3 |
| 17  | the stale-secret list treats a stale secret as current |                3 |
| 18  | the subscription gate admits a cancelled Subscription  |                3 |
| 19  | `ranza_app` granted execute on the rewrite             |                4 |
| 20  | `ranza_app` granted execute on the stale-secret list   |                4 |
| 21  | `ranza_worker` granted execute on rotating             |                3 |
| 22  | `ranza_app` granted select on the secrets table        |                4 |
| 23  | `PUBLIC` granted execute on the dispatch gate          |                3 |
| 24  | `ranza_app` granted select on the address column       |                3 |
| 25  | the dead-letter index dropped                          |                4 |

All 25 are red.

## Row 1 is red by an error, not an assertion

Breaking rotation so that it keeps no previous secret does not reach an assertion: the table's check constraint (a previous secret and its end date are both set or both null) raises first, because the function still stamps the end date. That is the constraint doing its job and is the stronger guard, but it means no assertion in the suite is shown to catch "rotating forgets the old secret" by itself. The integration suite does: `INT-DEF-02: a rotated secret signs beside the previous one for a day` is red if the worker never signs with the previous secret (below).

## Two breaks that were green at first, and what they found

Run at 81 assertions, rows 14 and 17 were not red. Each was passing for a different reason than its name.

- **14, no compare-and-swap on the secret.** Every rewrite test changed the secret and the previous secret together, so a check on the previous secret alone passed them all. A rewrite that is refused when only the secret changed is now asserted: `a rewrite is refused when the secret changed even though the previous secret is still what was read`, with the happy path beside it.
- **17, a stale secret treated as current.** Every fixture with a stale secret also had a previous secret to drop, so the Organization stayed on the list for the other reason. An endpoint whose only stale part is its secret is now a fixture, and the list must include it.

Both are red now (rows 14 and 17 above).

## The module and the worker

Run against the same private database, `tests/integration/loyalty-resources-api.test.ts` (25 tests) with the break applied in the source and the file restored afterwards (diffed against a copy):

| Break                                                   | Red                                                                                                              |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| the worker never signs with the previous secret         | `INT-DEF-02: a rotated secret signs beside the previous one for a day, and only the new one after`               |
| the re-encryption pass writes the secret back unchanged | `LY-DEF-05: a pass under a new current key rewrites an old and a plain secret, and the new key alone then signs` |

`tests/unit/integrations-endpoint-dialogs.test.tsx`:

| Break                                                      | Red                                                                                       |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Save no longer waits for something to differ               | `opens holding what the endpoint is, and saves nothing until something differs`           |
| the rotated-secret dialog loses both of its dismiss guards | `shows the new secret once, with when the old one stops, and it cannot be lost to Escape` |

The last row needs both guards gone. Removing either alone is green, because the dialog's `onOpenChange` guard and its Escape and outside-click handlers each stop a dismissal; they never disagree, so neither is tested separately and each stays as the other's backstop, as in the add-endpoint dialog.

## Not sabotaged, and why

- The Turkish and Arabic copy: there is no assertion that could say it is good, only that it exists in all three languages (the type fails without it).
- The deploy files: `deploy-compose-env.test.ts` asserts the variables are passed to both services; it was not broken by hand.
- The composition root's wiring of one resilient fetch per gateway. `provider-resilience.test.ts` shows that two `createResilientFetch` instances do not share a breaker; it cannot show that `composition.ts` builds two, because the payment dependencies are not exported from it. A change that handed both gateways one instance would stay green. Reading `resilientFor` in `apps/operator-workspace/src/server/composition.ts` is the only check on it.

## Station 6B's other tests, sabotaged in the same session

| Break                                                                 | Red                                                                                             |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| the payments breaker's counters hoisted out of `createResilientFetch` | both `one breaker per provider` tests                                                           |
| payments backoff always waits the ceiling                             | `payments: stays inside [0, ceiling]...` and `payments: sleeps the jittered amount...`          |
| Turkey-pack backoff always waits the ceiling                          | `turkey-pack: stays inside [0, ceiling]...` and `turkey-pack: sleeps the jittered amount...`    |
| the webhook pool not closed by `disconnectComposition`                | the `PG-S10-09` tests in `composition-pool-teardown.test.ts` (sabotaged earlier in the station) |

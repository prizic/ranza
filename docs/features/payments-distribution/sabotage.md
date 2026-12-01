# Payments and distribution: sabotage record

A passing test proves nothing until it has been seen to fail (`CLAUDE.md`, "Testing security claims"). Each run below changed one object, printed that the change was there (the `SABOTAGE` line is the proof), and ran the whole suite. The unchanged suites are green on the same database: `tests/database/payments_and_distribution.test.sql` 157 of 157, `tests/integration/payments-and-distribution.test.ts` 19 of 19, `tests/unit/payments-gateways.test.ts` 28 of 28 (2026-12-01).

How, for the database runs: `begin; <sabotage>; \i tests/database/payments_and_distribution.test.sql` through `psql -t -A -f`. The suite's own `rollback` undoes the sabotage with it. For the code runs: the source line was edited, the suite run, and the file restored from a copy; `git diff` of that file was empty afterwards.

## The database (`tests/database/payments_and_distribution.test.sql`, 157 assertions)

| Run | What was broken                                                                                 | Red | What that says                                                                                                                                                                                                                                                               |
| --- | ----------------------------------------------------------------------------------------------- | --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | `grant select on payment_gateway_secrets to ranza_app`                                          | 2   | PG-S1-04 and PG-S2-05: the secrets table is granted to nobody, and the application role cannot read it.                                                                                                                                                                      |
| B   | the dedupe index `payment_webhook_events_config_event_key` dropped                              | n/a | The reconciler's `ON CONFLICT` names that index, so the first delivery raises `there is no unique or exclusion constraint matching the ON CONFLICT specification` and the transaction aborts. That is a failure, not a counted red: it does not say which assertion owns it. |
| C   | the reconciler's `config.organization_id <> scoped` clause replaced by `false`                  | 3   | PG-S4-02 (a worker scoped to another Organization reconciles this gateway), and PG-S4-04 and PG-S4-05, which depend on a delivery being refused or taken in the right scope.                                                                                                 |
| D   | both append-only triggers on `payment_webhook_events` dropped                                   | 3   | PG-S5-01: what a delivery said is rewritten by the owner, its outcome is rewritten, and it is removed.                                                                                                                                                                       |
| E2  | `grant execute on app.reconcile_payment_webhook(...) to ranza_app` (the worker keeps its grant) | 1   | PG-S1-07: the three functions a provider's delivery reaches are executable by the worker and nobody else.                                                                                                                                                                    |

Run E (the same grant, but also revoking it from `ranza_worker`) is not recorded as a pass: the revoke broke every later delivery in the suite, so its only meaningful red is PG-S1-07 and the rest is the sabotage's own damage.

**Silence that is a finding (E2).** PG-S4-01, "a Staff session cannot call the reconciler", stays green when the application role is granted execute. It passes for a different reason than the one in its name: the function asks `app.worker_organization_id()` and refuses a caller with no worker scope with `42501`, so the grant is not what stops a Staff session. The two are separate layers, and they diverge exactly when someone grants execute; PG-S1-07 asserts the grant and PG-S4-01 the function's own gate, so both stay.

**A baseline fix this record exposed.** Before these runs, PG-S4-13 counted every audit record and outbox event in the database. It was green on a clean database and red after the integration and browser suites had run on the same one (15 against 7). Those reads, and the other audit reads in the file, are now scoped to the suite's own Organization.

## The application layer

| Run | What was broken                                                                                                                     | Red                                                                                                                                                                                                                                                                                        |
| --- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| F   | `verifyStripeSignature` returns `... \|\| true`                                                                                     | `tests/unit/payments-gateways.test.ts`: a body changed by one byte, another secret and a missing header, and a timestamp edited after signing (3 of 28). `tests/integration/payments-and-distribution.test.ts`: `with_a_wrong_signature_is_recorded_and_does_nothing` (1 of 18).           |
| G   | `for update` removed from the reconciler's read of the intent (applied to the database, then reverted by re-running the migrations) | `different_events_for_one_intent_racing_on_two_connections_leave_one_payment` (1 of 19), three runs of three. The Folio line's idempotency key still stops a second payment, so the sum is right, but the loser of the race raises instead of answering 200, and the provider would retry. |

**Silence that is a finding (G).** With the lock removed, `two_deliveries_racing_on_two_connections_leave_one_payment` stayed green three times of three. That test races one event, and the dedupe index on `(gateway_config_id, external_event_id)` already serialises it: the second connection waits for the first to commit and then finds the event recorded. The lock is untested by that test. The second race test above sends different events for one intent, which the index does not serialise, and it is the one that fails.

## The architecture checks

Each run added one line, ran the check, and removed the line; `git status` showed only the new test file afterwards and both checks were green again.

| Run | What was added                                                                          | Check                  | Red                                                                                              |
| --- | --------------------------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------------------------ |
| 1   | `process.env.PAYMENTS_ENCRYPTION_KEY_V1` in `packages/ranza/payments/src/module.ts`     | `pnpm test:boundaries` | `modules must receive configuration through their deps, not read process.env`, naming that file. |
| 2   | `import "@ranza/db"` in `apps/operator-workspace/src/features/distribution/messages.ts` | `pnpm lint:boundaries` | `tenant-data-only-through-the-server-funnel`, one violation.                                     |
| 4   | an import of `packages/adapters/ranza-inventory` from `packages/ranza/distribution`     | `pnpm lint:boundaries` | `ranza-must-not-import-adapters`, one violation.                                                 |
| 5   | a platform file containing "Guest", "Stay" and "Folio"                                  | `pnpm test:boundaries` | `platform modules must not reference Ranza vocabulary`, naming that file.                        |

**Silence that is a finding (run 3).** A relative import from `packages/ranza/distribution/src/index.ts` into `packages/ranza/payments/src/module.ts` produced no violation. `modules-do-not-reach-into-each-other` and `modules-expose-only-their-public-contract` match the paths `src/(domain|application|infrastructure)/`, and the two new modules are flat, so those rules cannot see a reach into them. Nothing in the two modules imports the other, and that is true today by construction, not because a check holds it. Closing the gap means widening those rules to every file under `src/` except `index.ts`, which touches every module and is not done here.

## Not run

- The webhook secret's scope check in the TypeScript handler was not sabotaged separately; the database refuses a worker of another Organization (run C) and the handler passes the Organization the database names.
- No run was made against the hosted database. A green local run says the migrations make the right database, not that the hosted one has them (`CLAUDE.md`).

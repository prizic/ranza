# Sabotage record: the public storefront and direct booking engine (Lane 5A)

A security test proves nothing until it has been seen to fail (AGENTS.md, "Testing security claims"). Each row below is one break made to the real database inside a transaction that is never committed, `tests/database/storefront.test.sql` run against it, and the assertions that went red. A break is a changed function body, a granted privilege or a loosened policy, and each was shown to have taken effect (the changed text was printed) before its result was believed. The suite is green (108 assertions) on the unbroken database.

The table was produced by re-running all 27 breaks on 2026-12-01 against the lane's database, after the suite's last edit. The assertions named are those that went red, up to six; the ids are the edge-case rows in [`edge-cases.csv`](edge-cases.csv), and a trailing letter is a second assertion under the same row.

|   # | Break                                                                                    | Red assertions                                             |
| --: | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
|   1 | published gate removed from storefront_property_by_slug                                  | SF-S3-09a, SF-S4-15a                                       |
|   2 | capability/subscription gate removed from storefront_property_by_slug                    | SF-S3-08, SF-S3-09a, SF-S4-15, SF-S4-16a                   |
|   3 | custom domain no longer scoped to its Organization (resolve)                             | SF-S2-10a, SF-S2-14                                        |
|   4 | custom domain for one Property no longer scoped to it (resolve)                          | SF-S2-11, SF-S2-13                                         |
|   5 | idempotency lookup removed (booking)                                                     | SF-S4-02, SF-S4-03 (then the suite aborted: duplicate key) |
|   6 | caller rate limit raised to 6000 (booking)                                               | SF-S4-22, SF-S4-23                                         |
|   7 | the function's own overlap check removed (booking)                                       | (none)                                                     |
|   8 | admits-gender filter removed (search)                                                    | SF-S3-01, SF-S3-04, SF-S3-05, SF-S3-06, SF-S3-07           |
|   9 | rooms let by the bed no longer excluded (search)                                         | SF-S3-01, SF-S3-02, SF-S3-04, SF-S3-05, SF-S3-06, SF-S3-07 |
|  10 | Stays no longer hold their nights (search)                                               | SF-S3-04, SF-S3-06                                         |
|  11 | configuration.manage no longer asked of the publisher                                    | SF-S1-14, SF-S2-16                                         |
|  12 | the price stamp reverted to ask reach only (a booking with nobody signed in is unpriced) | aborted at assertion 57: "that room has no price"          |
|  13 | ranza_app granted update on the listing table                                            | SF-S1-11                                                   |
|  14 | ranza_app granted select on the buckets                                                  | SF-S1-12                                                   |
|  15 | ranza_app granted select on the idempotency keys                                         | SF-S1-13                                                   |
|  16 | lead policy no longer asks configuration.manage                                          | SF-S6-11                                                   |
|  17 | lead policy opened to demo requests too                                                  | SF-S6-10, SF-S6-11, SF-S6-12                               |
|  18 | an Organization that is suspended counts as operating                                    | SF-S2-09                                                   |
|  19 | lead rate limit raised                                                                   | SF-S6-06                                                   |
|  20 | the Property's own door raised (booking)                                                 | SF-S4-18, SF-S5-04                                         |
|  21 | capability gate removed from the company's list of Properties                            | SF-S2-16                                                   |
|  22 | published gate removed from the company's list of Properties                             | SF-S2-16                                                   |
|  23 | reach removed from the publisher (the explicit clause)                                   | (none)                                                     |
|  24 | direct_booking no longer asked to publish                                                | SF-S1-07                                                   |
|  25 | the Configuration capability no longer asked of the publisher                            | SF-S1-07a                                                  |
|  26 | the bucket counter always says yes                                                       | SF-S4-18, SF-S4-22, SF-S4-23, SF-S5-04, SF-S6-06           |
|  27 | a key reused for a different booking is answered with the first                          | SF-S4-04                                                   |

24 of 27 breaks turned a named assertion red. The other three are the interesting ones.

## The three that did not turn an assertion red

**7. The booking definer's own overlap check removed.** The suite stays green. A room taken over the same nights is still refused, because the table has an exclusion constraint (`reservations_no_double_booking`) and the definer catches its violation and answers `unavailable`; the pre-check only saves the attempt a failed insert. The two never diverge for one caller, so a single-session pgTAP assertion cannot tell them apart. They diverge under concurrency, which is why `tests/integration/storefront.test.ts` has `SF-S4-05` with two connections. Removing the lock, the pre-check **and** the handler turns that test red (the loser gets the raw `23P01`); removing only the lock and the pre-check leaves it green (run three times, the definer shown to have lost its lock and kept its handler first), because the constraint and the handler still end with one booking and one refusal. The extra layers are kept so that the common case costs no failed insert and so that a change to the constraint's name or shape cannot silently turn a refusal into a 500.

**12. The price stamp reverted to ask reach only.** The suite does not turn an assertion red: it aborts at assertion 57 with `that room has no price`, because the booking definer's insert is then refused by `app.reservation_is_priced_when_taken()` for a caller with nobody signed in. 52 assertions never ran. That is a caught break (a suite that cannot finish is a failing suite), but it is not a named assertion in the first-red column, and it is recorded here so nobody counts it as one.

**23. Reach removed from the publisher's explicit clause.** The suite stays green. `app.can_use_capability` already asks for reach as part of the permission, so the explicit clause is implied by it and the two never diverge for any caller. It stays so that a change to the shared helper cannot widen the function silently.

## The one that went red and then aborted

**5.** With the idempotency lookup removed, `SF-S4-02` and `SF-S4-03` went red and the suite then aborted on the duplicate primary key the second insert hit, so the assertions after them in the file did not run. The first reds are real; the count of assertions "passing" in that run is not a count of assertions that were exercised.

## Fixtures that were not independent

Two things made the first full re-run meaningless, and both were the suite's, not the breaks':

- It looked a Guest up by email across the whole table, and two other Organizations in the same lane database (left by other suites) had a Guest with `ada@example.test`, so the lookup raised "more than one row returned by a subquery" in every run and aborted the suite before most assertions. Every lookup is now scoped to the fixture Organization. A suite that errors before it asserts reads as a suite with nothing to say; the counts above were checked against an error count of zero for every break except 5 and 12.
- `SF-S1-07a` was added after a break (#25, the Configuration capability no longer asked of the publisher) produced no red: the suite had no Property with the Configuration capability off, so that clause could never be the one that decided. `SF Aurora Hidden` is now such a Property, and the break goes red at `SF-S1-07a`.

## The integration tests

`tests/integration/storefront.test.ts` carries its breaks in its header. Each was applied, shown, run and restored: the anti-bot check removed (`SF-S4-34` red), the price comparison disabled (`SF-S4-33`), the `replayed` flag forced false (`SF-S4-03`), and the booking definer's lock, overlap check and violation handler all removed (`SF-S4-05` red with the raw `23P01`; the definer was restored from `pg_get_functiondef` and the pgTAP suite shown green again).

## The browser tests

`tests/browser/storefront.spec.ts` carries its breaks in its header: the Published checkbox no longer disabled while Direct booking is off (`SF-S1-07`), `dir="rtl"` replaced by `ltr` (`SF-S2-21`), and a new idempotency key on every press with the button never disabled (`SF-S4-26`, which went red because the second press was refused and replaced the confirmation). With the key kept and only the disabled state removed the test stays green (run, and shown green): the stored key answers the second press with the first booking, which is the layering it is there to prove.

## The edge-case table's own check

`tests/unit/storefront-edge-cases.test.ts` was shown red by renaming one pgTAP title in the table (`from the seventh` to `from the eighth`) and green again once restored.

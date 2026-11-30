# CRM: sabotage record

A passing test proves nothing until it has been seen to fail (`AGENTS.md`, "Testing security claims"). Each run below changes one object inside a transaction, prints that it changed, runs the whole suite `tests/database/crm_and_cross_module_analytics.test.sql` (139 assertions) and rolls back. The unchanged suite is 139 of 139 green on the same database.

How: `begin; <sabotage>; \i tests/database/crm_and_cross_module_analytics.test.sql`, through `psql -t -A -f`. The suite's own `rollback` undoes the sabotage with it.

| Run | What was broken                                     | Red | What that says                                                                                                                                                                                                                                                                                                    |
| --- | --------------------------------------------------- | --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A   | `app.crm_decide` without its erased clause          | 7   | The ledger gives an erased Guest the wrong reason (`skipped_no_consent` for `skipped_anonymized`): CR-S4-05, CR-S4-06, CR-S4-14, CR-S4-17, CR-S4-18 and the two preview counts. CR-S4-10 ("exactly one message queued") stays green: no message is sent to an erased Guest without the clause either (CR-DEF-01). |
| C   | the append-only triggers on the consent log removed | 17  | CR-S3-07 (rewrite, remove, empty) and every assertion that reads the log afterwards.                                                                                                                                                                                                                              |
| D   | the shared reach-and-permission gate opened         | 17  | CR-S2-05, -06, -07 and the reads that follow: an Owner of another Organization, the front desk and a one-Property Manager all get in.                                                                                                                                                                             |
| G   | the send command's permission gate removed          | 1   | CR-S4-04: a role that manages CRM without `crm.send_campaigns` sends. Only that one, because drafting and sending are separate permissions and nothing else depends on the gate.                                                                                                                                  |

Runs A, C, D and G were re-run or have their raw output kept (A on 2026-12-01 for this record). Further runs made while the suite was written (B, E, F: other gates and the consent halves) were not kept as output and are not claimed here.

## The application layer (2026-12-01)

The suites below run against a real database as `ranza_app` through the same code the screens call. Each run changed one thing in the source, printed that the edit was there (an `assert` that the old text occurred exactly once before it was replaced, and `git diff --stat` after), ran the suite, and restored the file from a copy; the restored suite was green afterwards.

`tests/integration/cross-module-analytics.test.ts` (14 tests, green unchanged):

| Run | What was broken                                                            | Red                                                                                                                                                                   |
| --- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| H   | the arrival mix asked about one Property instead of the whole Organization | `a_viewer_without_the_whole_organization_gets_no_mix_but_may_read_feedback_of_theirs` (1 of 10)                                                                       |
| I   | a room-night line no longer called a room                                  | `revenue_by_category_adds_up_to_the_headline`, `the_csv_holds_what_the_screen_holds_and_no_invented_zero` (2 of 10)                                                   |
| J   | feedback no longer limited to the Property (`where true`)                  | `feedback_is_this_property_and_this_period_only`, `the_csv_holds_what_the_screen_holds_and_no_invented_zero` (2 of 10)                                                |
| K   | the year earlier looked up eleven months back instead of twelve            | `revenue_and_rate_changes_are_exact` (1 of 13)                                                                                                                        |
| L   | the money gate removed from revenue by category                            | `a_viewer_without_money_has_no_revenue_by_category_and_the_csv_says_so` (1 of 14)                                                                                     |
| M   | the feedback gate replaced by `true`                                       | `a_viewer_without_crm_gets_no_feedback_and_no_mix_but_keeps_money`, `the_csv_holds_what_the_screen_holds_and_no_invented_zero` (2 of 14)                              |
| N   | the maintenance gate replaced by `true`                                    | `out_of_order_is_denied_where_the_property_has_not_switched_maintenance_on` (1 of 14). Before this run the gate had no real-database denied case at all.              |
| O   | the `minibar` category dropped from the rows, so they no longer add up     | `revenue_by_category_adds_up_to_the_headline` (1 of 14): the categories are compared with the headline the screen shows, not with a total rebuilt from the same rows. |

One more break was made and not recorded as a pass: the arrival mix first resolved the merged Guest on the wrong side (the account's linked Guest instead of the arrival's), and `mix_counts_each_arrival_once_by_the_strongest_account` went red with corporate 1 and direct 2 where 2 and 1 belong. That was a defect in the first version of the query, fixed, not a sabotage.

`tests/integration/crm.test.ts` (15 tests, green unchanged):

| Run | What was broken                                                                                                                        | Red                                                                                                                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| P   | the four commands that return nothing run with `$queryRaw` again (cancel a campaign, answer feedback, edit a campaign, edit a segment) | `editing_a_draft_and_a_segment_persists_it`, `a_cancelled_draft_cannot_then_be_sent`, `is_answered_once` (3 of 15) |

Run P is also a defect found, not only a proof: before the fix none of those four commands could persist, because `$queryRaw` fails reading a `void` column after the work is done and the transaction rolls back. The pgTAP suite cannot see it, since it calls the functions in SQL.

What is not proved, and is said here rather than left to be assumed: the housekeeping board and the HR module are ports in the integration test and are exercised only by the browser spec (the board, at the browser tests' Property) and by their own suites; the readiness mapping of a custom housekeeping status other than dirty, clean or inspected is not tested.

## Defects the browser run found

The first run of the whole browser spec against a real server found two defects that no earlier suite could, and each is fixed and held.

- A sent campaign made the Campaigns tab throw as it rendered. Every date on the Customers screen was passed to `formatDate` with `dateStyle`, which `Intl.DateTimeFormat` refuses beside the day, month and year that `formatDate` supplies itself. The screens had never rendered a row with a date, because there was no data. Six call sites; held by `tests/unit/crm-module.test.ts` and by the spec's send walk (CR-S9-08).
- A month with no Stay and no charge hid the whole "Across departments" section with its rates. Rooms out of order and Guest feedback do not depend on a Stay, so the section is now drawn under the empty state (CR-S10-19).

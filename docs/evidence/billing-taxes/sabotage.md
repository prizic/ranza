# Sabotage record: billing, taxes, deposits and cashier shifts (ADR 0072)

Suite: `tests/database/billing_taxes_deposits_and_shifts.test.sql` (144 assertions).
Each row below was run on a database rebuilt from the migrations: the object was
altered, the altered definition was printed to show the change took effect, then
the suite was run. Every row ended red on the assertions named, and the database
was rebuilt afterwards. The final run of `pnpm db:test` is green (64 suites).

| #   | What was broken                                                       | Altered object, as printed                                       | Red assertions                                              |
| --- | --------------------------------------------------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------- |
| A   | `folio_lines_insert_finance` ends `else true` instead of `else false` | `with_check` now ends `ELSE true END`                            | TX-S3-14 (a refund), TX-S3-15 (a discount)                  |
| B   | exclusive tax rounds down, not half-up                                | `tax_minor := (2 * p_amount_minor * p_rate_bps) / 20000;`        | TX-S1-01                                                    |
| C   | the refund cap `paid - refunded` removed                              | `if false then` in `app.refund_payment`                          | TX-S5-12, then TX-S8-11 to TX-S8-13 and TX-S8-19 downstream |
| D   | `security_deposit_events_within_held` dropped                         | trigger count 0                                                  | TX-S8-05, S8-07, S8-12, S8-13, S8-14, S8-20, S10-05         |
| E   | `cashier_shifts_one_open_key` dropped                                 | index count 0                                                    | TX-S9-03                                                    |
| F   | transfer same-Stay check removed                                      | definition no longer contains `source.stay_id <> target.stay_id` | TX-S6-16                                                    |
| G   | `property_tax_rules_read_accessible_property` reads `using (true)`    | `qual: true`                                                     | TX-S2-09 (another Organization's Manager reads none)        |
| H   | `app.room_nights_due` joins a Stay's Folio without `is_primary`       | `is_primary` absent from the definition                          | TX-S6-10, TX-S6-11                                          |
| I   | `security_deposit_events_append_only` dropped                         | trigger count 0                                                  | TX-S8-17, S8-18, S8-19, S10-07, S10-09, S10-12              |
| K   | `folio_lines_reversal_leaves_no_orphan` dropped                       | trigger count 0                                                  | TX-S4-07, TX-S4-09, TX-S6-20                                |

## Two sabotages that first produced no red

**C, the refund cap.** The first run of C failed nothing. `app.refund_payment`
asks two questions, "not more than was paid and not yet refunded" and "not more
than the Folio holds as credit", and every application path keeps credit at or
below paid-and-unrefunded, so the second subsumed the first. They diverge for a
credit the migration role writes straight in, which is what TX-S5-11 to TX-S5-13
now do, and C is red on TX-S5-12 because of it. The paid cap binds there.

**J, `folio_receipts_sequence_key` dropped.** Still no red, and no assertion was
added. `(property_id, sequence_year, sequence_number)` and
`(property_id, receipt_number)` are two spellings of one key while the number is
formatted `R-<year>-<sequence>`: `folio_receipts_number_key` already refuses the
duplicate the sequence index would. The sequence index stays so that a future
change of the number format cannot reopen duplicate sequence numbers silently.
It is untested for that reason, not because it is proven redundant forever.

## Integration and browser suites

These were broken the same way (the change printed, then the suite run).

| #   | What was broken                                                                    | Red                                                                        |
| --- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| L   | `onboarding_checklist_items_signed_off` trigger disabled                           | `onboarding-checklist`: "approves go-live only after every other step"     |
| M   | `residentsToInvite` stops filtering on an address (`reservationIds: rows.map ...`) | `onboarding-checklist`: TX-S13-02                                          |
| N   | `openSplitFolio` as first written, one statement reading its own insert            | `billing-taxes-deposits`: the split-folio test (a real defect, then fixed) |

A run of the browser spec against `next build` found three defects no unit test
could: a `"use server"` file exporting a constant, two client components
importing package values (which pulled the database client into the browser
bundle), and a `formatDate` call passing `dateStyle` beside the day, month and
year it already sets. It also found copy that promised dashes in a code the
database restricts to letters, digits and underscores, and the Turkish and
English `codeFormat` strings swapped.

## Environment note

The reserved Docker Postgres for this lane became unusable when the host disk
filled (the Docker VM's root filesystem returned I/O errors), so the runs above
were made against a native PostgreSQL 17.12 on 127.0.0.1:54533 with pgTAP 1.3.3
built from source, the same major version the project image uses.

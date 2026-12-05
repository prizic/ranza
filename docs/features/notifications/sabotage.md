# Sabotage record: notification deliverability and storefront alerts

A test that cannot fail is worse than no test. Each break below was applied to a
copy of a migrated database, the suite
[`notifications_deliverability_and_storefront.test.sql`](../../../tests/database/notifications_deliverability_and_storefront.test.sql)
was run against it, and the assertions that went red are listed. The change was
checked by reading the function's definition back (`pg_get_functiondef`) before
the result was believed. Run on 2026-12-05 against PostgreSQL 17 with pgTAP, on a
private cluster built by applying every migration in order.

The method, for each row: `create database sab template <migrated>`; read the
definition with `select pg_get_functiondef('<function>'::regprocedure)`; replace
the quoted text with the replacement exactly once; run the result; run the suite;
drop `sab`. A grant is changed with the statement shown.

## Functions rewritten

| Row        | Function                                   | Find                                                                                                                                     | Replace                                                                   | Went red                                                                                                                             |
| ---------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| SF-DEF-05  | `app.storefront_create_direct_booking`     | `if p_expected_total_minor is not null` + newline + `     and p_expected_total_minor is distinct from`                                   | `if false` + newline + `     and p_expected_total_minor is distinct from` | 4: a stale total is refused as `price_changed`; nothing written; no Guest made; a rate edited after the quote                        |
| SF-DEF-02  | `app.direct_booking_notification_details`  | `     and booking.booking_source = 'direct_web'` + newline                                                                               | (nothing)                                                                 | 1: a reservation not made on the storefront is not written to even when it carries a storefront key                                  |
| INV-DEF-03 | `app.inventory_low_stock_alert_targets`    | `and 'inventory.manage' = any (role.permissions)`                                                                                        | `and true`                                                                | 1: the owner and the assigned manager are told; the desk and the unassigned manager are not                                          |
| INV-DEF-03 | `app.inventory_low_stock_alert_targets`    | `and app.capability_is_available(stock.scope_id, 'inventory', 'inventory')`                                                              | `and true`                                                                | 1: a Property that does not keep inventory is told nothing                                                                           |
| NT-DEF-02  | `app.resident_overdue_alert_candidates`    | `- 30`                                                                                                                                   | `- 3000`                                                                  | 1 (then the suite raises on a second row): the instalment forty-five days late is not due an alert                                   |
| NT-DEF-02  | `app.resident_overdue_alert_candidates`    | `and app.capability_is_available(` + newline + `           resident.property_id, 'billing_folios', 'finance')`                           | `and true`                                                                | 1: a Property that does not keep billing writes to nobody about money                                                                |
| NT-DEF-13  | `notifications.claim_message`              | `  if found then` + newline + `    update notifications.messages` + newline + `       set status = 'suppressed'`                         | the same with `if false then`                                             | 3: a suppressed address is not handed to a transport; the message says why and spent no attempt; a suppressed message is not retried |
| NT-DEF-07  | `notifications.capped_organizations`       | `where recent.last_hour >= coalesce(limits.hourly_cap, 1000)` + newline + `      or recent.last_day >= coalesce(limits.daily_cap, 5000)` | `where false`                                                             | 3: the hourly ceiling, the batch not pushed out by a backlog, the daily ceiling                                                      |
| NT-DEF-06  | `notifications.retry_dead_letter`          | `or not app.has_organization_permission(target_organization_id, 'integrations.manage')`                                                  | `or false`                                                                | 1: Staff who do not manage the integrations cannot put anything back                                                                 |
| NT-DEF-06  | `notifications.retry_dead_letter`          | `if held.status = 'suppressed' then`                                                                                                     | `if false then`                                                           | 1: a suppressed message is not a dead letter and is not retried                                                                      |
| NT-DEF-08  | `notifications.redact_expired_credentials` | `interval '30 days'` (both)                                                                                                              | `interval '0 days'`                                                       | 2: three finished credential messages older than the link's life are blanked; a link that is still alive is not touched              |

## Grants changed

| Row        | Statement                                                                                   | Went red                                                                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NT-DEF-13  | `grant execute on function notifications.record_suppression(text, text, text) to ranza_app` | 1: only the worker records a suppression                                                                                                                    |
| SF-DEF-02  | `grant execute on function app.direct_booking_notification_details(uuid) to ranza_app`      | 1: the confirmation details are executable by ranza_worker alone                                                                                            |
| INV-DEF-03 | `grant execute on function app.inventory_low_stock_alert_targets(uuid, uuid) to ranza_app`  | 1: who to tell is the worker's to ask and nobody else's                                                                                                     |
| NT-DEF-08  | `grant execute on function notifications.redact_expired_credentials() to ranza_app`         | 1: only the worker sweeps                                                                                                                                   |
| NT-DEF-06  | `revoke execute on function notifications.retry_dead_letter(uuid, uuid) from ranza_app`     | the suite raises `permission denied for function retry_dead_letter` at the manager's retry, so everything after it is lost: red by error, not by a `not ok` |

## What stayed green, and why

- **`and guest.anonymized_at is null` in `direct_booking_notification_details`.**
  Deleting it fails nothing, and no state exists in which it would. The database
  refuses an anonymized guest that still holds an address
  (`guests_anonymized_hold_nothing`), and the function already requires an address,
  so the missing address binds. The filter is kept as defence beside it, and
  `SF-DEF-02: a guest who has been anonymized has no address and is written to by
nobody` is true for that reason.
- **The desk-booking assertion alone** (a reservation with no storefront key) is
  passing for a different reason than its name: the join on `storefront_bookings`
  and the missing price both exclude it. The source filter has its own assertion,
  on a priced reservation made by phone that carries a storefront key, and that one
  goes red when the filter goes. The fixture asserts it is priced, so it cannot
  quietly become unpriced.

## What a sabotage found while writing this

The first version of the source-filter fixture inserted a price directly. The
reservation's trigger overwrote it with null (a price is taken from the rate book,
for a Property the caller reaches or the storefront names), so the fixture was
unpriced and the filter was untested. It would have stayed green for ever. The
fixture now sets `app.storefront_booking_property` around the insert and asserts
the price, which is what turned the break red.

## Not covered by sabotage

The webhook's signature check, the retry word mapping, the proxy depth and the
renderers are TypeScript and are covered by `tests/unit/mail-webhook.test.ts`,
`tests/unit/storefront-client-address.test.ts`, `tests/unit/trusted-proxy-count.test.ts`,
`tests/unit/notifications-adapter.test.ts` and
`tests/unit/notifications-queue-section.test.tsx`. Their tests assert the refusal
cases (a body changed by one character, a swapped id, a stale timestamp, a
prepended address) and were not separately broken.

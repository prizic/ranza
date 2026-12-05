# Changelog

All notable changes to `@ranza/distribution` will be documented in this file.

## Unreleased

- `createSafeIcalFetch`: the iCal feed is read only from a public https address, checked on the text and on every resolved address before connecting, with no redirects, a 10 s deadline, a 5 MiB cap, jittered retries and a per-host circuit breaker. `feed_not_public` refuses such an address when a connection is saved and when it is synced.

## 0.0.0

- Initial release (ADR 0084, Proposed): rate plans with a basis-point adjustment, seasonal and day-of-week rules with one winner per night, restrictions (stop-sell, minimum and maximum stay, closed to arrival and departure) and a stay quote in integers that never returns zero for no price.
- Channel connections and an idempotent, atomic booking import that leaves a conflict row, not a Guest, when it cannot place a booking; an append-only sync ledger; an iCal feed adapter and a sandbox adapter.
- A forecast of what is on the books at 30, 60 and 90 days: occupancy, ADR and RevPAR in integers.

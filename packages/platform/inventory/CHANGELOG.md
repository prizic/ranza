# @ranza/platform-inventory

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- The `inventory` schema: `items`, `locations`, an append-only `movements`
  ledger, `stock_counts` and `stock_count_lines`, and the `stock_on_hand` view,
  all under forced row-level security and written only by `security definer`
  commands ([ADR 0075](../../../docs/adr/0075-platform-inventory-and-immutable-stock-movements.md)).
- The permissions `inventory.view`, `inventory.manage` and `inventory.adjust`.
- Commands: locations and items (create, update), receipt, issue, wastage,
  return, paired transfer, reversal, and stock counts (start, record, post,
  cancel). Each is idempotent on a key where it posts a movement.
- Reads: locations, items, stock balances with weighted-average valuation and a
  low-stock flag, a keyset-paginated ledger, and stock counts with a variance
  preview.
- Events `inventory.movement_posted` and `inventory.low_stock_reached`.

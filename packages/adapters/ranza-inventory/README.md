# @ranza/adapter-inventory

Where Ranza's Property becomes the platform inventory module's opaque scope. The
module (`@ranza/platform-inventory`) holds stock at a `scopeId` and may not say
Property; this is the side of the line where it does.

## What it does

- `createPropertyInventory({ db })` wraps the module so a caller speaks in
  `propertyId`, and nothing else changes: it adds no check of its own, because
  the gates are the database's (Subscription, Entitlement, capability, reach,
  permission).
- Names what the database gates on, once: `INVENTORY_MODULE_KEY` and
  `INVENTORY_CAPABILITY_KEY` (both `"inventory"`) and `INVENTORY_PERMISSIONS`
  (`inventory.view`, `inventory.manage`, `inventory.adjust`).
- Re-exports the module's contracts, so the Operator Workspace imports from one
  place.

Nothing may depend on this package but a host (ADR 0013, blueprint 9.8).

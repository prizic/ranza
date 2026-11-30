# @ranza/adapter-procurement

Where Ranza's Property becomes the platform procurement module's opaque scope.
The module (`@ranza/platform-procurement`) buys and receives at a `scopeId` and
may not say Property; this is the side of the line where it does.

## What it does

- `createPropertyProcurement({ db })` wraps the module so a caller speaks in
  `propertyId`, and nothing else changes: it adds no check of its own, because
  the gates are the database's (Subscription, Entitlement, capability, reach,
  permission).
- Names what the database gates procurement on, once: `PROCUREMENT_MODULE_KEY`
  and `PROCUREMENT_CAPABILITY_KEY` (both `"procurement"`) and
  `PROCUREMENT_PERMISSIONS` (`procurement.view`, `.manage`, `.approve`,
  `.receive`).
- Re-exports the module's contracts, so the Operator Workspace imports from one
  place.

Receiving goods also posts stock through `@ranza/platform-inventory`'s command,
so the receiver needs `inventory.manage` and the inventory capability at the same
Property. The adapter does not paper over that: it is two modules' gates, both
the database's.

Nothing may depend on this package but a host (ADR 0013, blueprint 9.8).

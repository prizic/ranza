# @ranza/adapter-procurement

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- `createPropertyProcurement`: the platform procurement module with a Property
  as its scope, for the Operator Workspace.
- The names the database gates procurement on: `PROCUREMENT_MODULE_KEY`,
  `PROCUREMENT_CAPABILITY_KEY` and `PROCUREMENT_PERMISSIONS`.

# Changelog

All notable changes to `@ranza/control-plane` will be documented in this file.

## 0.0.0

- Initial release (CP-S1, ADR 0070): typed calls over the twelve `control_plane.*` functions — who is asking, the Organizations, the audit trail, platform health, the Organization lifecycle (create with an Owner invitation, suspend and reactivate, subscription and entitlements), the support actions (a person's lookup, the operator-assisted second-factor reset that closes ADR 0010's gap, dead-letter inspection and replay) — and `assertControlPlaneRoleSafety`, which refuses to start on a role that is a superuser, bypasses row-level security, owns a table or holds any table privilege.

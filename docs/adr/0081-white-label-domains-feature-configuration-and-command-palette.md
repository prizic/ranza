# 0081. A custom domain serves the brand only once DNS proves it, a capability is switched only inside the Subscription, and the palette finds only what the viewer may read

Date: 2026-12-01

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0019](0019-a-live-screen-uses-tanstack-query-scoped-to-the-tenant.md),
[ADR 0036](0036-a-property-is-configured-and-its-currency-is-fixed-by-its-first-folio.md)
and [ADR 0046](0046-an-organization-brands-the-portal-with-one-colour-and-one-logo.md).
The rows are
[`docs/features/whitelabel-and-command-palette/edge-cases.csv`](../features/whitelabel-and-command-palette/edge-cases.csv)
(`WL-S1` to `WL-S3`). Every one is `proposed`: this ADR and those rows are the
owner's to approve, on the pull request.

## Context

Blueprint 8 (BR-DEF-01 to 07) asked for what ADR 0046 left out: a name, a
typeface, a custom domain, an email sender identity, a few renamed words and a
brand per Property. Feature Configuration asked for the Organization's default
language, a way for a Property to switch capabilities within what it has bought,
and settings that resolve by scope. The Workspace asked for one place to jump to
a record or a page, and to keep a filtered list.

Each of the three has a way to go wrong that the existing tests could not see: a
domain someone merely typed would serve another Organization's brand; a
Subscription's limit enforced by a button would be enforced by nothing; a search
that read rows through the policy alone would show a front desk clerk Folios.

## Decisions

**1. A domain is claimed, then proved by DNS, and only the database says so.**
`brand_custom_domains` holds a claim. The status and the verification token are
the database's: no client can write either (column grants), and the token is
`ranza-verify=<32 hex>` chosen by `gen_random_uuid()`. The host reads the TXT
record at `_ranza.<hostname>` and hands the records to `app.verify_brand_domain`,
which compares them with the stored token and moves the claim to `verified`. A
failed lookup is a failed lookup, never "no record": the outcome says the
resolver is unavailable and the cause is logged. Uniqueness is **partial**, on
verified hostnames only, so a second Organization may claim a name but cannot
prove it while the first holds it. A domain is disabled, never deleted, and comes
back only by being proved again.

**2. A hostname draws the brand; the visitor's language still wins.** The Portal
reads the `Host` header, asks `resolveByHost` (which names no Organization,
Property or token in its answer) and draws the brand name, typeface and default
language. The default language is consulted only when the visitor's cookie and
`Accept-Language` name no supported one, so the extra lookup happens on a bare
first visit and nowhere else. Typography is one of four bundled faces; a font
address is not storable, so no remote stylesheet can be loaded. Arabic pages keep
the face that draws Arabic.

**3. The sender identity is write-only to everyone but the brand manager.** The
sender name and address carry no select grant; one definer reader returns them to
whoever holds `branding.manage` across the Organization. An address is used as
`From` only when its domain, or a subdomain, is a verified domain of that
Organization.

**4. A capability is switched only inside the Subscription.**
`app.set_property_capability_enabled` takes the `(module, capability)` pair, checks
it against the catalogue, requires an active Entitlement for that module, refuses
to switch off the capability that switches capabilities or the first destination,
and records both states with the reason. The panel lists only entitled modules: a
module the Subscription does not include is absent, not greyed.

**5. A setting resolves from the most specific scope that sets it.**
`feature_configurations` is keyed by registered setting and scope (outlet,
department, Property, Organization); the resolver falls back one scope at a time
to the product default. A value is written only by the audited setter, which
validates type, range and length against the registration. A reader without
`configuration.manage` gets the product default and no hint of the real value.

**6. The palette searches what the viewer may read, at the Property in use.**
`/api/search` runs through the viewer's own tenant context and asks the permission
beside the rows, because a policy bounds reach, not capability: Folios need
`finance.manage_folio`, work orders a maintenance permission, and Billing must be
switched on and entitled. Pages come from the rail's own entries, which already
hold only what is entitled, permitted and open. Typed text is escaped as text.
Recents live in module memory per Property and go with the page, so a sign-out,
an Organization switch and a Property switch, each a full load, clear them: the
rule ADR 0019 sets for anything a tenant's client holds. Saved views store
flat URL query filters; applying one is following a link. The Reservations tab
became addressable (`?tab=`) so that what is saved is what is on screen.

## What is not done, and why

- Mail is not yet sent as the brand's identity: `senderIdentity` exists and is
  tested, but `@ranza/adapter-notifications` does not read it (WL-DEF-01).
- The four renameable words are stored and validated; the Portal's copy does not
  read them yet (WL-DEF-02).
- Registered configuration keys are stored, validated and resolved; no feature
  consumes them yet (WL-DEF-03).
- Search is a plain case-insensitive match: no Turkish `İ`/`ı` folding, and no
  database indexes on the search columns (WL-DEF-04, WL-DEF-05).
- Two people editing one value see the last write, and both are recorded
  (WL-DEF-06). No Resident or Portal read of feature configuration (WL-DEF-07).
- The membership clause inside `app.verify_brand_domain` is implied by the
  permission and capability checks, so deleting it fails no test. It stays so
  that a future change to those helpers cannot widen the function silently
  (WL-DEF-09; recorded in the sabotage record).

## Migrations

`20260916022500_whitelabel_domains_typography_and_property_brands`,
`20260916022600_feature_configuration_scopes_and_self_service_capabilities` and
`20260916022700_workspace_saved_views_and_global_search`. Policies are hand-written
SQL in the same files. The pgTAP suite is
`tests/database/whitelabel_and_feature_config.test.sql`; each assertion's red
result under sabotage is in
[`docs/features/whitelabel-and-command-palette/sabotage.md`](../features/whitelabel-and-command-palette/sabotage.md).

## Needs the owner

Approval of this ADR and the `WL-` rows. A decision on whether the sender identity
should ship wired into notifications in the next slice or wait for the notifications
module's own review.

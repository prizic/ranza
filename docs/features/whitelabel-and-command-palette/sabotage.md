# Sabotage record: white-label, Feature Configuration and the command palette (Lane 4D)

A security test proves nothing until it has been seen to fail (AGENTS.md, "Testing security claims"). Each row below is one break made to the real database inside a transaction that is never committed, the pgTAP suite `tests/database/whitelabel_and_feature_config.test.sql` run against it, and the number of assertions that went red. A break is a changed function definition, a dropped constraint, a dropped or widened policy or a granted privilege, and each was shown to have taken effect before its count was believed. The suite is green (208 assertions) on the unbroken database.

The table was produced by re-running all 30 breaks on 2026-12-01 against the dedicated local database. The rows named are those in the first red assertions, up to four, not every row that went red.

| Break                                                                                                   | Red assertions | Rows named                   |
| ------------------------------------------------------------------------------------------------------- | -------------: | ---------------------------- |
| drop brand_custom_domains_verified_hostname_key                                                         |              1 | WL-S1-11                     |
| verify_brand_domain: token comparison disabled                                                          |              8 | WL-S1-08, WL-S1-09, WL-S1-10 |
| set_property_capability_enabled: gate 2 (entitlement) removed                                           |              4 | WL-S2-03                     |
| set_property_capability_enabled: capability matched on its key alone, not the (module, capability) pair |              3 | WL-S2-03                     |
| set_property_capability_enabled: self-lockout guard removed                                             |              3 | WL-S2-03, WL-S2-04           |
| set_feature_configuration: value validation removed                                                     |              8 | WL-S2-09, WL-S2-13           |
| workspace_saved_views_update_own widened to using (true)                                                |              3 | WL-S3-05, WL-S3-08           |
| UPDATE (status, verified_at) granted on brand_custom_domains                                            |              2 | WL-S1-08                     |
| resolve_brand_by_host: pending domains resolve too                                                      |              1 | WL-S1-10                     |
| verified_email_sender: a pending domain proves the sender                                               |              1 | WL-S1-18                     |
| organization_brands_terminology_allowlisted dropped                                                     |              5 | WL-S1-05                     |
| set_organization_default_locale: whole-Organization reach removed                                       |              1 | WL-S2-02                     |
| property_brand_overrides_update: branding.manage removed                                                |              1 | WL-S1-15                     |
| set_feature_configuration: whole-Organization reach removed for Organization scope                      |              2 | WL-S2-11, WL-S2-13           |
| brand_custom_domains_insert: whole-Organization reach removed                                           |              1 | WL-S1-04                     |
| brand_custom_domains_insert: branding.manage removed                                                    |              1 | WL-S1-04                     |
| verify_brand_domain: branding.manage removed                                                            |              3 | WL-S1-08, WL-S1-10           |
| verify_brand_domain: membership removed                                                                 |              0 | (none)                       |
| workspace_saved_views_read_shared: reach removed                                                        |              2 | WL-S3-06                     |
| workspace_saved_views_insert: author not named                                                          |              2 | WL-S3-01, WL-S3-04           |
| feature_configurations_read_property: reach removed                                                     |              1 | WL-S2-12                     |
| property_brand_overrides_read_resident widened to true                                                  |              3 | WL-S1-14, WL-S1-15, WL-S1-16 |
| property_brand_overrides_insert: branding.manage removed                                                |              1 | WL-S1-15                     |
| brand_custom_domains_hostname_is_dns dropped                                                            |              6 | WL-S1-07                     |
| organization_brands_email_sender_name_format dropped                                                    |              2 | WL-S1-03, WL-S1-06           |
| organization_brands_typography_preset_known dropped                                                     |              4 | WL-S1-02, WL-S1-10, WL-S1-12 |
| SELECT granted on the sender columns                                                                    |              1 | WL-S1-06                     |
| workspace_saved_views_filters_valid dropped                                                             |              4 | WL-S3-02, WL-S3-04           |
| DELETE granted on brand_custom_domains                                                                  |              2 | WL-S1-19                     |
| INSERT granted on feature_configurations                                                                |              4 | WL-S1-19, WL-S2-12           |

29 of 30 breaks turned the suite red.

## The break that produced no red

`verify_brand_domain: membership removed` leaves the suite green. The function checks that the caller is a member of the Organization, then that they hold `branding.manage` across it, then that the Organization's Subscription includes the Configuration capability. The permission is read from the Organization's own memberships, so it already fails for a non-member: the first clause is implied by the second and the two never diverge. The assertions pass for the second reason, not the one in their name. The clause stays so that a future change to the shared permission helper cannot widen the function silently, and the gap is recorded as WL-DEF-09 rather than hidden.

## A fixture that was not independent

The first re-run of these breaks on 2026-12-01 reported zero red for nearly every row. The cause was the suite, not the breaks: it copied every row of `brand_custom_domains` into its temporary table, and rows left by an integration run in the same database collided on the table's primary key, so the suite errored before reaching the assertions. It now copies only the Organizations it created. A suite that errors before it asserts looks like a suite with nothing to say, which is why the re-run counts above were checked against an error count of zero.

## The integration tests

`tests/integration/whitelabel-and-config.test.ts` and `tests/integration/global-search.test.ts` carry their own break lists in their file headers: the Entitlement status ignored in the panel's join, the permission asked of the wrong scope, the Folio read without `finance.manage_folio`, the query text interpolated into SQL, the lapsed Subscription not checked. Each was applied, shown, run and restored.

## The browser tests

`WL-S1-10` (a verified hostname draws the brand in the Portal) was broken by making `hostBrandOf` return nothing: the test failed on its first assertion (`/tr/stay` where `/ar/stay` was expected) and passed again once restored.

# Changelog

All notable changes to `@ranza/crm` will be documented in this file.

## 0.0.0

- Initial release (ADR 0080, Proposed): corporate, agency, university and partner accounts with an agreed discount and credit limit, Guests and group bookings linked to them, and their production per currency.
- An append-only consent log per Guest and channel. The latest row decides; a withdrawal is a row, never a delete. Erasing a Guest withdraws every channel.
- Saved segments over a short fixed list of criteria, previewed as exact counts in the same four buckets a send records.
- Campaigns: drafted with `crm.manage`, sent once with `crm.send_campaigns`, in one transaction that decides each Guest once and queues a message only for a Guest who agreed on the channel and has not been erased.
- Interactions (kept as written) and Guest feedback, with one answer each and the average kept in tenths.
- A command that returns nothing (cancel a campaign, answer feedback, edit a campaign or a segment) is run with `$executeRaw`. Run with `$queryRaw` it did its work, failed reading an empty result, and rolled the work back, so none of the four could persist.

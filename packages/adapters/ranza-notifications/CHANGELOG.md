# @ranza/adapter-notifications

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- `renderMessage(key, locale, data, channel)`: the staff invitation, the
  guest-portal invitation, the password reset, the booking confirmation and the
  overdue-instalment alert, in Turkish, English and Arabic, as text and as HTML
  with a right-to-left wrapper for Arabic
  ([ADR 0069](../../../docs/adr/0069-platform-notifications-and-account-recovery.md)).
- `queueStaffInvitationEmail`, `queuePortalInvitationEmail`,
  `queueBookingConfirmationEmail` and `queueOverdueInstalmentAlert`, each on the
  caller's transaction and each idempotent on a key built from what caused the
  message.

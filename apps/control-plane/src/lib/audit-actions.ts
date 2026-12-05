/**
 * The audit trail's actions that have words. next-intl keys cannot contain a
 * dot, so each action's own dotted name is mapped to the catalogue key that
 * holds its words; one the catalogue has not heard of is shown by its own name,
 * which is the truth, rather than hidden.
 */
export const AUDIT_ACTION_KEYS = {
  "organization.created": "auditActions.organization_created",
  "organization.suspended": "auditActions.organization_suspended",
  "organization.reactivated": "auditActions.organization_reactivated",
  "subscription.updated": "auditActions.subscription_updated",
  "user.mfa_reset": "auditActions.user_mfa_reset",
  "user.suspended": "auditActions.user_suspended",
  "user.reactivated": "auditActions.user_reactivated",
  "outbox.dead_letter_replayed": "auditActions.outbox_dead_letter_replayed",
  "operator.bootstrapped": "auditActions.operator_bootstrapped",
} as const;

export type KnownAuditAction = keyof typeof AUDIT_ACTION_KEYS;

export const KNOWN_AUDIT_ACTIONS = Object.keys(
  AUDIT_ACTION_KEYS,
) as KnownAuditAction[];

export function isKnownAuditAction(value: string): value is KnownAuditAction {
  return Object.hasOwn(AUDIT_ACTION_KEYS, value);
}

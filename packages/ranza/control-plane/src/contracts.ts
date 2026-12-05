/**
 * The Control Plane's vocabulary. "Operator" here is a person at Prizic who uses
 * the Control Plane — never an Organization, and never a Staff Member (ADR 0070).
 */

export const OPERATOR_ROLES = [
  "platform_admin",
  "support_agent",
  "billing_admin",
  "ops_readonly",
] as const;
export type OperatorRole = (typeof OPERATOR_ROLES)[number];

export type OperatorStatus = "active" | "suspended";

/** Which roles may do what. The database enforces it; this is what a screen asks to decide what to offer. */
export const ROLES_THAT_MAY = {
  createOrganization: ["platform_admin"],
  setOrganizationStatus: ["platform_admin", "billing_admin"],
  updateSubscription: ["platform_admin", "billing_admin"],
  resetMfa: ["platform_admin", "support_agent"],
  setUserStatus: ["platform_admin"],
  replayDeadLetter: ["platform_admin", "support_agent"],
} as const satisfies Record<string, readonly OperatorRole[]>;

export function mayDo(
  role: OperatorRole,
  action: keyof typeof ROLES_THAT_MAY,
): boolean {
  return (ROLES_THAT_MAY[action] as readonly OperatorRole[]).includes(role);
}

/** What a reason must be before the database will take it. */
export const MINIMUM_REASON_LENGTH = 5;
export const MAXIMUM_REASON_LENGTH = 2000;

export type OrganizationStatus =
  "pending" | "active" | "suspended" | "archived";
export type SubscriptionStatus =
  "trialing" | "active" | "past_due" | "suspended" | "cancelled";
export type EntitlementStatus = "active" | "revoked";

/**
 * The modules and capabilities an Organization can be given. A list the Control
 * Plane offers, not one the database enforces: a new module is a new Entitlement
 * row and needs no migration, so the catalogue grows with the product here.
 */
export const ENTITLEMENT_MODULES = [
  "platform_core",
  "front_office",
  "guest_services",
  "housekeeping",
  "food_and_beverage",
  "inventory",
  "procurement",
  "billing_folios",
  "human_resources",
  "analytics",
  "maintenance",
  "turkey_pack",
  "crm",
  "payments",
  "distribution",
  "loyalty",
  "resources",
] as const;

export const PROPERTY_CAPABILITIES = [
  "today",
  "configuration",
  "staff_administration",
  "integrations",
  "front_desk",
  "attendance",
  "portal_stay_overview",
  "guest_experience",
  "housekeeping",
  "food_and_beverage",
  "inventory",
  "procurement",
  "finance",
  "people",
  "human_resources",
  "analytics",
  "maintenance",
  "turkey_pack",
  "crm",
  "payments",
  "distribution",
  "loyalty",
  "resources",
] as const;

/** What a new Organization gets unless the operator chooses otherwise: enough to sign in and set itself up. */
export const DEFAULT_ENTITLEMENTS: readonly string[] = ["platform_core"];
export const DEFAULT_CAPABILITIES: readonly string[] = [
  "today",
  "configuration",
  "staff_administration",
];

/** How long an Owner's invitation link lives, as the Workspace's own do. */
export const OWNER_INVITATION_LIFETIME_DAYS = 7;

export interface Operator {
  operatorId: string;
  role: OperatorRole;
  status: OperatorStatus;
}

export interface OrganizationSummary {
  id: string;
  name: string;
  status: OrganizationStatus;
  defaultLocale: string;
  createdAt: Date;
  propertyCount: number;
  staffCount: number;
  subscriptionStatus: SubscriptionStatus | null;
}

export interface OrganizationPage {
  organizations: OrganizationSummary[];
  total: number;
}

export interface PropertyDetail {
  id: string;
  name: string;
  status: string;
  timezone: string;
  currency: string;
  capabilities: { capabilityKey: string; enabled: boolean }[];
}

export interface OrganizationDetail {
  id: string;
  name: string;
  status: OrganizationStatus;
  defaultLocale: string;
  createdAt: Date;
  updatedAt: Date;
  subscription: {
    status: SubscriptionStatus;
    createdAt: Date;
    updatedAt: Date;
  } | null;
  entitlements: { moduleKey: string; status: EntitlementStatus }[];
  properties: PropertyDetail[];
  staffCount: number;
  pendingInvitations: number;
}

export interface CreateOrganizationInput {
  organizationName: string;
  defaultLocale: "tr" | "en" | "ar";
  propertyName: string;
  timezone: string;
  currency: string;
  subscriptionStatus: "trialing" | "active";
  entitlements: readonly string[];
  capabilities: readonly string[];
  /** Absent: no Owner is invited, and somebody with database access must add one. */
  ownerEmail?: string;
  reason: string;
  requestId?: string;
}

export interface CreatedOrganization {
  organizationId: string;
  propertyId: string;
  ownerUserId: string | null;
  invitationId: string | null;
  /**
   * The only time the link's secret exists in the clear: the database holds its
   * digest and the audit record holds neither. The caller shows it once.
   */
  invitationToken: string | null;
  invitationExpiresAt: Date | null;
}

export interface UpdateSubscriptionInput {
  organizationId: string;
  subscriptionStatus?: SubscriptionStatus;
  /** Module key to its new status. */
  entitlements?: Readonly<Record<string, EntitlementStatus>>;
  capabilities?: readonly {
    propertyId: string;
    capabilityKey: string;
    enabled: boolean;
  }[];
  reason: string;
  requestId?: string;
}

export interface SupportedUser {
  userId: string;
  email: string;
  status: string;
  hasLogin: boolean;
  twoFactorEnabled: boolean;
  isOperator: boolean;
}

/** What a platform administrator can set a person's account to (OA-S1-24). */
export type UserStatus = "active" | "suspended";

export interface UserStatusChange {
  userId: string;
  status: UserStatus;
  /** How many sessions ended with a suspension; none for a reactivation. */
  sessionsRevoked: number;
}

export interface MfaReset {
  userId: string;
  factorsRemoved: number;
  sessionsRevoked: number;
}

export interface DeadLetter {
  eventId: string;
  organizationId: string;
  organizationName: string | null;
  eventType: string;
  attempts: number;
  lastError: string | null;
  occurredAt: Date;
  deadAt: Date;
  payloadKeys: string[];
  payloadBytes: number;
}

export interface DeadLetterPage {
  deadLetters: DeadLetter[];
  total: number;
}

export interface AuditRecord {
  id: string;
  occurredAt: Date;
  operatorUserId: string;
  operatorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  targetOrganizationId: string | null;
  targetOrganizationName: string | null;
  reason: string;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  requestId: string | null;
}

export interface AuditPage {
  records: AuditRecord[];
  total: number;
}

export interface AuditFilter {
  action?: string;
  organizationId?: string;
  operatorUserId?: string;
  limit?: number;
  offset?: number;
}

export interface PlatformHealth {
  organizations: {
    total: number;
    active: number;
    pending: number;
    suspended: number;
    archived: number;
  };
  properties: number;
  deadLetters: number;
  stalledEvents: number;
  deadNotifications: number;
  failedWebhookDeliveries24h: number;
  recentFailedDeliveries: {
    id: string;
    organizationId: string;
    organizationName: string;
    eventType: string;
    lastFailure: string | null;
    attempts: number;
    failedAt: Date;
  }[];
  recentActions: {
    id: string;
    occurredAt: Date;
    action: string;
    targetType: string;
    targetOrganizationId: string | null;
  }[];
}

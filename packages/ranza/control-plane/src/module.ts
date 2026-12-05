import { createHash, randomBytes } from "node:crypto";
import {
  OWNER_INVITATION_LIFETIME_DAYS,
  type AuditFilter,
  type AuditPage,
  type AuditRecord,
  type CreateOrganizationInput,
  type CreatedOrganization,
  type DeadLetterPage,
  type MfaReset,
  type Operator,
  type OrganizationDetail,
  type OrganizationPage,
  type OrganizationStatus,
  type PlatformHealth,
  type SubscriptionStatus,
  type SupportedUser,
  type UpdateSubscriptionInput,
  type UserStatus,
  type UserStatusChange,
} from "./contracts";
import { refusalsNamed } from "./errors";
import type { ControlPlaneDeps } from "./ports";

/**
 * Every call here is one `control_plane.*` function and nothing else: this
 * module holds no SQL that reads or writes a table, because the role it runs as
 * has no grant on one. What it adds is types, the mapping of a refusal to a
 * named error, and the one piece of work that must not happen in the database —
 * minting the secret in an Owner's invitation link, so that the database only
 * ever holds its digest.
 *
 * `operatorUserId` is the first argument of every call, and it is the Ranza user
 * id the server funnel resolved from the session. It is never read from a
 * request body: the database asks who it is before it does anything, but a
 * caller that passed somebody else's id would be asking as them.
 */

type Row = Record<string, unknown>;

const text = (value: unknown): string => String(value);
const maybeText = (value: unknown): string | null =>
  value === null || value === undefined ? null : String(value);
const count = (value: unknown): number => Number(value ?? 0);
const when = (value: unknown): Date =>
  value instanceof Date ? value : new Date(String(value));

function digest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function createControlPlaneModule(deps: ControlPlaneDeps) {
  const { db } = deps;

  /** Who is asking, or null when they are nobody here — which is an answer, not an error. */
  async function whoami(operatorUserId: string): Promise<Operator | null> {
    const rows = await db.$queryRawUnsafe<Row[]>(
      "select operator_id, role, status from control_plane.whoami($1::uuid)",
      operatorUserId,
    );
    const row = rows[0];
    if (!row) return null;
    return {
      operatorId: text(row.operator_id),
      role: text(row.role) as Operator["role"],
      status: text(row.status) as Operator["status"],
    };
  }

  async function listOrganizations(
    operatorUserId: string,
    filter: {
      search?: string;
      status?: OrganizationStatus;
      limit?: number;
      offset?: number;
    } = {},
  ): Promise<OrganizationPage> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        `select * from control_plane.list_organizations(
           $1::uuid, $2::text, $3::text, $4::int, $5::int)`,
        operatorUserId,
        filter.search ?? null,
        filter.status ?? null,
        filter.limit ?? 25,
        filter.offset ?? 0,
      ),
    );
    return {
      total: count(rows[0]?.total_count),
      organizations: rows.map((row) => ({
        id: text(row.id),
        name: text(row.name),
        status: text(row.status) as OrganizationStatus,
        defaultLocale: text(row.default_locale),
        createdAt: when(row.created_at),
        propertyCount: count(row.property_count),
        staffCount: count(row.staff_count),
        subscriptionStatus: maybeText(
          row.subscription_status,
        ) as SubscriptionStatus | null,
      })),
    };
  }

  async function getOrganization(
    operatorUserId: string,
    organizationId: string,
  ): Promise<OrganizationDetail> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<{ detail: Row }[]>(
        "select control_plane.get_organization($1::uuid, $2::uuid) as detail",
        operatorUserId,
        organizationId,
      ),
    );
    const detail = rows[0]?.detail as Row;
    const organization = detail.organization as Row;
    const subscription = detail.subscription as Row | null;
    return {
      id: text(organization.id),
      name: text(organization.name),
      status: text(organization.status) as OrganizationStatus,
      defaultLocale: text(organization.default_locale),
      createdAt: when(organization.created_at),
      updatedAt: when(organization.updated_at),
      subscription: subscription
        ? {
            status: text(subscription.status) as SubscriptionStatus,
            createdAt: when(subscription.created_at),
            updatedAt: when(subscription.updated_at),
          }
        : null,
      entitlements: (detail.entitlements as Row[]).map((entry) => ({
        moduleKey: text(entry.module_key),
        status: text(entry.status) as "active" | "revoked",
      })),
      properties: (detail.properties as Row[]).map((property) => ({
        id: text(property.id),
        name: text(property.name),
        status: text(property.status),
        timezone: text(property.timezone),
        currency: text(property.currency),
        capabilities: (property.capabilities as Row[]).map((capability) => ({
          capabilityKey: text(capability.capability_key),
          enabled: capability.enabled === true,
        })),
      })),
      staffCount: count(detail.staff_count),
      pendingInvitations: count(detail.pending_invitations),
    };
  }

  /**
   * Provisions an Organization, its first Property, its subscription, its
   * Entitlements and — when an address is given — its Owner and their
   * invitation, as one audited act.
   */
  async function createOrganization(
    operatorUserId: string,
    input: CreateOrganizationInput,
  ): Promise<CreatedOrganization> {
    const invites = Boolean(input.ownerEmail?.trim());
    const token = invites ? randomBytes(32).toString("base64url") : null;
    const expiresAt = invites
      ? new Date(
          Date.now() + OWNER_INVITATION_LIFETIME_DAYS * 24 * 60 * 60 * 1000,
        )
      : null;

    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        `select * from control_plane.create_organization_and_property(
           $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text,
           $7::text, $8::text[], $9::text[], $10::text, $11::text,
           $12::timestamptz, $13::text, $14::text)`,
        operatorUserId,
        input.organizationName,
        input.defaultLocale,
        input.propertyName,
        input.timezone,
        input.currency,
        input.subscriptionStatus,
        [...input.entitlements],
        [...input.capabilities],
        invites ? (input.ownerEmail ?? null) : null,
        token ? digest(token) : null,
        expiresAt ? expiresAt.toISOString() : null,
        input.reason,
        input.requestId ?? null,
      ),
    );
    const row = rows[0] as Row;
    return {
      organizationId: text(row.organization_id),
      propertyId: text(row.property_id),
      ownerUserId: maybeText(row.owner_user_id),
      invitationId: maybeText(row.invitation_id),
      invitationToken: token,
      invitationExpiresAt: expiresAt,
    };
  }

  async function setOrganizationStatus(
    operatorUserId: string,
    input: {
      organizationId: string;
      status: "active" | "suspended";
      reason: string;
      requestId?: string;
    },
  ): Promise<{
    previousStatus: OrganizationStatus;
    status: OrganizationStatus;
  }> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        `select * from control_plane.set_organization_status(
           $1::uuid, $2::uuid, $3::text, $4::text, $5::text)`,
        operatorUserId,
        input.organizationId,
        input.status,
        input.reason,
        input.requestId ?? null,
      ),
    );
    const row = rows[0] as Row;
    return {
      previousStatus: text(row.previous_status) as OrganizationStatus,
      status: text(row.status) as OrganizationStatus,
    };
  }

  async function updateSubscription(
    operatorUserId: string,
    input: UpdateSubscriptionInput,
  ): Promise<void> {
    await refusalsNamed(() =>
      db.$queryRawUnsafe(
        `select control_plane.update_subscription_and_entitlements(
           $1::uuid, $2::uuid, $3::text, $4::jsonb, $5::jsonb, $6::text, $7::text)`,
        operatorUserId,
        input.organizationId,
        input.subscriptionStatus ?? null,
        input.entitlements ? JSON.stringify(input.entitlements) : null,
        input.capabilities
          ? JSON.stringify(
              input.capabilities.map((capability) => ({
                property_id: capability.propertyId,
                capability_key: capability.capabilityKey,
                enabled: capability.enabled,
              })),
            )
          : null,
        input.reason,
        input.requestId ?? null,
      ),
    );
  }

  /** By exact address, for the support screen; null when there is no such account. */
  async function lookupUser(
    operatorUserId: string,
    email: string,
  ): Promise<SupportedUser | null> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        "select * from control_plane.lookup_user_for_support($1::uuid, $2::text)",
        operatorUserId,
        email,
      ),
    );
    const row = rows[0];
    if (!row) return null;
    return {
      userId: text(row.user_id),
      email: text(row.email),
      status: text(row.status),
      hasLogin: row.has_login === true,
      twoFactorEnabled: row.two_factor_enabled === true,
      isOperator: row.is_operator === true,
    };
  }

  /**
   * Removes a person's second factor and ends every session they have, so their
   * next sign-in is sent to enrol again. The secret and the codes are deleted
   * unread: no function here ever returns them.
   */
  async function resetUserMfa(
    operatorUserId: string,
    input: { targetUserId: string; reason: string; requestId?: string },
  ): Promise<MfaReset> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        "select * from control_plane.reset_user_mfa($1::uuid, $2::uuid, $3::text, $4::text)",
        operatorUserId,
        input.targetUserId,
        input.reason,
        input.requestId ?? null,
      ),
    );
    const row = rows[0] as Row;
    return {
      userId: text(row.user_id),
      factorsRemoved: count(row.factors_removed),
      sessionsRevoked: count(row.sessions_revoked),
    };
  }

  /**
   * Suspends or reactivates a person (OA-S1-24). A suspension ends every
   * session they hold in the same transaction, so it takes effect on their next
   * request and not when a cookie expires; their memberships are kept, so a
   * reactivation restores exactly what they had.
   */
  async function setUserStatus(
    operatorUserId: string,
    input: {
      targetUserId: string;
      status: UserStatus;
      reason: string;
      requestId?: string;
    },
  ): Promise<UserStatusChange> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        "select * from control_plane.set_user_status($1::uuid, $2::uuid, $3::text, $4::text, $5::text)",
        operatorUserId,
        input.targetUserId,
        input.status,
        input.reason,
        input.requestId ?? null,
      ),
    );
    const row = rows[0] as Row;
    return {
      userId: text(row.target_user_id),
      status: text(row.new_status) === "suspended" ? "suspended" : "active",
      sessionsRevoked: count(row.sessions_revoked),
    };
  }

  async function listDeadLetters(
    operatorUserId: string,
    page: { limit?: number; offset?: number } = {},
  ): Promise<DeadLetterPage> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        "select * from control_plane.list_dead_letters($1::uuid, $2::int, $3::int)",
        operatorUserId,
        page.limit ?? 25,
        page.offset ?? 0,
      ),
    );
    return {
      total: count(rows[0]?.total_count),
      deadLetters: rows.map((row) => ({
        eventId: text(row.event_id),
        organizationId: text(row.organization_id),
        organizationName: maybeText(row.organization_name),
        eventType: text(row.event_type),
        attempts: count(row.attempts),
        lastError: maybeText(row.last_error),
        occurredAt: when(row.occurred_at),
        deadAt: when(row.dead_at),
        payloadKeys: (row.payload_keys as string[]) ?? [],
        payloadBytes: count(row.payload_bytes),
      })),
    };
  }

  async function replayDeadLetter(
    operatorUserId: string,
    input: { eventId: string; reason: string; requestId?: string },
  ): Promise<{ eventType: string; organizationId: string }> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        "select * from control_plane.replay_dead_letter($1::uuid, $2::uuid, $3::text, $4::text)",
        operatorUserId,
        input.eventId,
        input.reason,
        input.requestId ?? null,
      ),
    );
    const row = rows[0] as Row;
    return {
      eventType: text(row.event_type),
      organizationId: text(row.organization_id),
    };
  }

  async function platformHealth(
    operatorUserId: string,
  ): Promise<PlatformHealth> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<{ health: Row }[]>(
        "select control_plane.get_platform_health($1::uuid) as health",
        operatorUserId,
      ),
    );
    const health = rows[0]?.health as Row;
    const organizations = health.organizations as Row;
    return {
      organizations: {
        total: count(organizations.total),
        active: count(organizations.active),
        pending: count(organizations.pending),
        suspended: count(organizations.suspended),
        archived: count(organizations.archived),
      },
      properties: count(health.properties),
      deadLetters: count(health.dead_letters),
      stalledEvents: count(health.stalled_events),
      deadNotifications: count(health.dead_notifications),
      failedWebhookDeliveries24h: count(health.failed_webhook_deliveries_24h),
      recentFailedDeliveries: (health.recent_failed_deliveries as Row[]).map(
        (delivery) => ({
          id: text(delivery.id),
          organizationId: text(delivery.organization_id),
          organizationName: text(delivery.organization_name),
          eventType: text(delivery.event_type),
          lastFailure: maybeText(delivery.last_failure),
          attempts: count(delivery.attempts),
          failedAt: when(delivery.failed_at),
        }),
      ),
      recentActions: (health.recent_actions as Row[]).map((action) => ({
        id: text(action.id),
        occurredAt: when(action.occurred_at),
        action: text(action.action),
        targetType: text(action.target_type),
        targetOrganizationId: maybeText(action.target_organization_id),
      })),
    };
  }

  async function listAuditRecords(
    operatorUserId: string,
    filter: AuditFilter = {},
  ): Promise<AuditPage> {
    const rows = await refusalsNamed(() =>
      db.$queryRawUnsafe<Row[]>(
        `select * from control_plane.list_audit_records(
           $1::uuid, $2::text, $3::uuid, $4::uuid, $5::int, $6::int)`,
        operatorUserId,
        filter.action ?? null,
        filter.organizationId ?? null,
        filter.operatorUserId ?? null,
        filter.limit ?? 25,
        filter.offset ?? 0,
      ),
    );
    return {
      total: count(rows[0]?.total_count),
      records: rows.map((row): AuditRecord => ({
        id: text(row.id),
        occurredAt: when(row.occurred_at),
        operatorUserId: text(row.operator_user_id),
        operatorEmail: text(row.operator_email),
        action: text(row.action),
        targetType: text(row.target_type),
        targetId: text(row.target_id),
        targetOrganizationId: maybeText(row.target_organization_id),
        targetOrganizationName: maybeText(row.target_organization_name),
        reason: text(row.reason),
        beforeState: (row.before_state as Record<string, unknown>) ?? null,
        afterState: (row.after_state as Record<string, unknown>) ?? null,
        requestId: maybeText(row.request_id),
      })),
    };
  }

  return {
    whoami,
    listOrganizations,
    getOrganization,
    createOrganization,
    setOrganizationStatus,
    updateSubscription,
    lookupUser,
    resetUserMfa,
    setUserStatus,
    listDeadLetters,
    replayDeadLetter,
    platformHealth,
    listAuditRecords,
  };
}

export type ControlPlaneModule = ReturnType<typeof createControlPlaneModule>;

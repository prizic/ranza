import "server-only";
import {
  ControlPlaneError,
  ENTITLEMENT_MODULES,
  MAXIMUM_REASON_LENGTH,
  MINIMUM_REASON_LENGTH,
  PROPERTY_CAPABILITIES,
  type ControlPlaneErrorCode,
  type EntitlementStatus,
  type SubscriptionStatus,
} from "@ranza/control-plane";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import { currentOperator, currentRequestId } from "./viewer";

/**
 * Every change an operator makes, in one place, so that each of them is checked,
 * attributed, performed and recorded the same way (ADR 0070).
 *
 * The acting operator is whoever the funnel resolves from the session — never a
 * field of the request. The reason is checked here for the person's benefit and
 * again by the database, which is the check that counts. A refusal is worded for
 * the screen and recorded in the log with the operator's id, the action and the
 * code; a refused call leaves no audit row because nothing was done, so the log
 * is where a denied attempt is found. What is not a refusal — a connection that
 * dropped, a bug — is logged whole and answered as `unavailable`, never worded
 * as though somebody had been told no.
 */

export type ActionFailure =
  ControlPlaneErrorCode | "not_signed_in" | "unavailable";

export type ActionResult<T extends object = Record<never, never>> =
  ({ ok: true } & T) | { ok: false; failure: ActionFailure };

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-9a-f][0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function failed(failure: ActionFailure): { ok: false; failure: ActionFailure } {
  return { ok: false, failure };
}

function trimmedReason(reason: unknown): string | null {
  if (typeof reason !== "string") return null;
  const value = reason.trim();
  return value.length >= MINIMUM_REASON_LENGTH &&
    value.length <= MAXIMUM_REASON_LENGTH
    ? value
    : null;
}

/** The part every action shares. `run` gets the operator's id and the request's. */
async function acting<T extends object>(
  action: string,
  run: (context: {
    userId: string;
    requestId: string | undefined;
    controlPlane: ReturnType<typeof getComposition>["controlPlane"];
  }) => Promise<T>,
): Promise<ActionResult<T>> {
  const operator = await currentOperator();
  if (!operator) return failed("not_signed_in");
  const requestId = await currentRequestId();
  const { logger, metrics } = telemetry();
  try {
    const result = await run({
      userId: operator.userId,
      requestId,
      controlPlane: getComposition().controlPlane,
    });
    metrics.incCounter("operator.actions", { action, outcome: "done" });
    logger.info("operator.action_done", {
      ...(requestId ? { requestId } : {}),
      meta: { action, userId: operator.userId },
    });
    return { ok: true, ...result };
  } catch (error) {
    if (error instanceof ControlPlaneError) {
      metrics.incCounter("operator.actions", {
        action,
        outcome: error.code,
      });
      logger.warn("operator.action_refused", {
        ...(requestId ? { requestId } : {}),
        meta: { action, code: error.code, userId: operator.userId },
      });
      return failed(error.code);
    }
    metrics.incCounter("operator.actions", { action, outcome: "failed" });
    logger.error("operator.action_failed", {
      ...(requestId ? { requestId } : {}),
      meta: { action, userId: operator.userId },
      error,
    });
    return failed("unavailable");
  }
}

export interface CreateOrganizationRequest {
  organizationName: string;
  defaultLocale: string;
  propertyName: string;
  timezone: string;
  currency: string;
  subscriptionStatus: string;
  entitlements: string[];
  capabilities: string[];
  ownerEmail: string;
  reason: string;
}

const oneOf = <T extends string>(value: string, list: readonly T[]) =>
  list.includes(value as T);

export async function createOrganization(request: CreateOrganizationRequest) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (
    !request.organizationName.trim() ||
    !request.propertyName.trim() ||
    !isSupportedLocale(request.defaultLocale) ||
    !oneOf(request.subscriptionStatus, ["trialing", "active"] as const) ||
    !/^[A-Z]{3}$/.test(request.currency) ||
    !request.timezone.trim() ||
    !request.entitlements.every((key) => oneOf(key, ENTITLEMENT_MODULES)) ||
    !request.capabilities.every((key) => oneOf(key, PROPERTY_CAPABILITIES))
  ) {
    return failed("invalid");
  }
  const ownerEmail = request.ownerEmail.trim();
  if (ownerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)) {
    return failed("invalid");
  }

  return acting(
    "organization.create",
    async ({ userId, requestId, controlPlane }) => {
      const created = await controlPlane.createOrganization(userId, {
        organizationName: request.organizationName.trim(),
        defaultLocale: request.defaultLocale as "tr" | "en" | "ar",
        propertyName: request.propertyName.trim(),
        timezone: request.timezone.trim(),
        currency: request.currency,
        subscriptionStatus: request.subscriptionStatus as "trialing" | "active",
        entitlements: request.entitlements,
        capabilities: request.capabilities,
        ...(ownerEmail ? { ownerEmail } : {}),
        reason,
        ...(requestId ? { requestId } : {}),
      });

      // The link names the Workspace, which is another host. Without a configured
      // address there is no honest link to give, so none is: the operator is told
      // the invitation exists and that the address is missing.
      const origin = workspaceOrigin();
      const locale = isSupportedLocale(request.defaultLocale)
        ? request.defaultLocale
        : "en";
      return {
        organizationId: created.organizationId,
        invitationUrl:
          created.invitationToken && origin
            ? `${origin}${localizeHref(locale, "accept-invitation")}?token=${encodeURIComponent(created.invitationToken)}`
            : null,
        invitationRequested: created.invitationId !== null,
        invitationExpiresAt: created.invitationExpiresAt?.toISOString() ?? null,
      };
    },
  );
}

function workspaceOrigin(): string | null {
  const configured = process.env.WORKSPACE_URL;
  if (!configured) return null;
  try {
    return new URL(configured).origin;
  } catch (error) {
    telemetry().logger.error("config.workspace_url_invalid", { error });
    return null;
  }
}

export async function setOrganizationStatus(request: {
  organizationId: string;
  status: string;
  reason: string;
}) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (
    !UUID.test(request.organizationId) ||
    !oneOf(request.status, ["active", "suspended"] as const)
  ) {
    return failed("invalid");
  }
  return acting(
    "organization.set_status",
    async ({ userId, requestId, controlPlane }) => ({
      ...(await controlPlane.setOrganizationStatus(userId, {
        organizationId: request.organizationId,
        status: request.status as "active" | "suspended",
        reason,
        ...(requestId ? { requestId } : {}),
      })),
    }),
  );
}

export async function updateSubscription(request: {
  organizationId: string;
  subscriptionStatus: string | null;
  entitlements: Record<string, string>;
  capabilities: {
    propertyId: string;
    capabilityKey: string;
    enabled: boolean;
  }[];
  reason: string;
}) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (
    !UUID.test(request.organizationId) ||
    (request.subscriptionStatus !== null &&
      !oneOf(request.subscriptionStatus, [
        "trialing",
        "active",
        "past_due",
        "suspended",
        "cancelled",
      ] as const)) ||
    !Object.entries(request.entitlements).every(
      ([key, status]) =>
        oneOf(key, ENTITLEMENT_MODULES) &&
        oneOf(status, ["active", "revoked"] as const),
    ) ||
    !request.capabilities.every(
      (item) =>
        UUID.test(item.propertyId) &&
        oneOf(item.capabilityKey, PROPERTY_CAPABILITIES),
    )
  ) {
    return failed("invalid");
  }
  return acting(
    "organization.update_subscription",
    async ({ userId, requestId, controlPlane }) => {
      await controlPlane.updateSubscription(userId, {
        organizationId: request.organizationId,
        ...(request.subscriptionStatus
          ? {
              subscriptionStatus:
                request.subscriptionStatus as SubscriptionStatus,
            }
          : {}),
        ...(Object.keys(request.entitlements).length > 0
          ? {
              entitlements: request.entitlements as Record<
                string,
                EntitlementStatus
              >,
            }
          : {}),
        ...(request.capabilities.length > 0
          ? { capabilities: request.capabilities }
          : {}),
        reason,
        ...(requestId ? { requestId } : {}),
      });
      return {};
    },
  );
}

export async function resetUserMfa(request: {
  userId: string;
  reason: string;
}) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (!UUID.test(request.userId)) return failed("invalid");
  return acting(
    "user.mfa_reset",
    async ({ userId, requestId, controlPlane }) => ({
      ...(await controlPlane.resetUserMfa(userId, {
        targetUserId: request.userId,
        reason,
        ...(requestId ? { requestId } : {}),
      })),
    }),
  );
}

export async function setUserStatus(request: {
  userId: string;
  status: string;
  reason: string;
}) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (!UUID.test(request.userId)) return failed("invalid");
  if (request.status !== "active" && request.status !== "suspended") {
    return failed("invalid");
  }
  const status = request.status;
  return acting(
    status === "suspended" ? "user.suspended" : "user.reactivated",
    async ({ userId, requestId, controlPlane }) => ({
      ...(await controlPlane.setUserStatus(userId, {
        targetUserId: request.userId,
        status,
        reason,
        ...(requestId ? { requestId } : {}),
      })),
    }),
  );
}

export async function replayDeadLetter(request: {
  eventId: string;
  reason: string;
}) {
  const reason = trimmedReason(request.reason);
  if (!reason) return failed("reason_required");
  if (!UUID.test(request.eventId)) return failed("invalid");
  return acting(
    "outbox.replay_dead_letter",
    async ({ userId, requestId, controlPlane }) => ({
      ...(await controlPlane.replayDeadLetter(userId, {
        eventId: request.eventId,
        reason,
        ...(requestId ? { requestId } : {}),
      })),
    }),
  );
}

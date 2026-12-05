"use server";

import {
  createOrganization,
  replayDeadLetter,
  resetUserMfa,
  setOrganizationStatus,
  setUserStatus,
  updateSubscription,
  type CreateOrganizationRequest,
} from "../../../server/operator-actions";

/**
 * The console's server actions. Each is one line on purpose: who is acting is
 * decided inside `src/server/operator-actions.ts` from the session, never from
 * anything passed here, and every action there checks, performs and records the
 * same way. Next serves these over a public POST, so nothing in this file may
 * be trusted to have come from the page that renders its form.
 */

export async function createOrganizationAction(
  request: CreateOrganizationRequest,
) {
  return createOrganization(request);
}

export async function setOrganizationStatusAction(
  request: Parameters<typeof setOrganizationStatus>[0],
) {
  return setOrganizationStatus(request);
}

export async function updateSubscriptionAction(
  request: Parameters<typeof updateSubscription>[0],
) {
  return updateSubscription(request);
}

export async function resetUserMfaAction(
  request: Parameters<typeof resetUserMfa>[0],
) {
  return resetUserMfa(request);
}

export async function setUserStatusAction(
  request: Parameters<typeof setUserStatus>[0],
) {
  return setUserStatus(request);
}

export async function replayDeadLetterAction(
  request: Parameters<typeof replayDeadLetter>[0],
) {
  return replayDeadLetter(request);
}

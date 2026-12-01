"use server";

import { revalidatePath } from "next/cache";
import {
  REFUSED,
  commandActor,
  isUuid,
  outcomeOf,
  type CommandOutcome,
} from "./feature-command";
import { getComposition } from "./composition";

/**
 * API keys' writes (ADR 0085). Issuing a key returns its raw value once, in the
 * outcome, and nowhere else: it is not stored, and a page that is reloaded
 * cannot show it again.
 */

export type ApiKeyOutcome =
  CommandOutcome | { status: "created"; rawKey: string; keyPrefix: string };

const EXPIRY = /^\d{4}-\d{2}-\d{2}$/;

export async function createApiKeyAction(
  locale: string,
  propertyId: string,
  input: { name: string; scopes: readonly string[]; expiresOn: string | null },
): Promise<ApiKeyOutcome> {
  const actor = await commandActor(locale, "api_keys.manage", propertyId);
  if (!actor) return REFUSED;
  if (input.expiresOn !== null && !EXPIRY.test(input.expiresOn)) {
    return { status: "invalid", field: "expiresAt" };
  }
  try {
    const created = await getComposition().apiKeys.create(actor.userId, {
      organizationId: actor.organizationId,
      name: input.name,
      scopes: input.scopes,
      // The end of the chosen day, in UTC: a key does not stop at breakfast.
      expiresAt:
        input.expiresOn === null
          ? null
          : new Date(`${input.expiresOn}T23:59:59Z`),
    });
    revalidatePath(`/${locale}/integrations`);
    return {
      status: "created",
      rawKey: created.rawKey,
      keyPrefix: created.keyPrefix,
    };
  } catch (error) {
    return outcomeOf("api_keys.create", { propertyId }, error);
  }
}

export async function revokeApiKeyAction(
  locale: string,
  propertyId: string,
  keyId: string,
): Promise<CommandOutcome> {
  const actor = await commandActor(
    locale,
    "api_keys.manage",
    propertyId,
    keyId,
  );
  if (!actor || !isUuid(keyId)) return REFUSED;
  try {
    await getComposition().apiKeys.revoke(actor.userId, keyId);
    revalidatePath(`/${locale}/integrations`);
    return { status: "done" };
  } catch (error) {
    return outcomeOf("api_keys.revoke", { propertyId }, error);
  }
}

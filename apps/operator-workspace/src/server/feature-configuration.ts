"use server";

import { revalidatePath } from "next/cache";
import {
  CONFIGURATION_SCOPES,
  DEFAULT_LOCALES,
  type ConfigurationScope,
  type FeatureRefusal,
  type SettingValue,
} from "@ranza/core";
import { isSupportedLocale } from "@ranza/i18n";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Saving the Feature Configuration section: the default language, a
 * capability's switch, and a registered setting at a scope (ADR 0081).
 *
 * Each goes to a database command that asks all five gates itself and records
 * who and why, so nothing here decides who may. What this layer owns is the
 * outcome a form can word: a refusal is a reason, never English, and anything
 * that is not a refusal is a fault that is reported and not shown.
 */

export type FeatureOutcome =
  | { status: "idle" }
  | { status: "saved" }
  | { status: "unchanged" }
  | { status: "refused"; refusal: FeatureRefusal }
  | { status: "signedOut" }
  | { status: "error" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(form: FormData, key: string): string {
  return String(form.get(key) ?? "");
}

function refusalOf(error: unknown): FeatureRefusal | null {
  return error instanceof Error &&
    error.name === "FeatureConfigurationError" &&
    "refusal" in error
    ? (error.refusal as FeatureRefusal)
    : null;
}

function failed(
  command: string,
  context: Record<string, string>,
  error: unknown,
): FeatureOutcome {
  const refusal = refusalOf(error);
  if (refusal) return { status: "refused", refusal };
  console.error(`configuration.${command}_failed`, context, error);
  return { status: "error" };
}

async function request(
  form: FormData,
): Promise<{ userId: string; locale: string; propertyId: string } | null> {
  const locale = text(form, "locale");
  const propertyId = text(form, "propertyId");
  if (!isSupportedLocale(locale) || !UUID.test(propertyId)) return null;
  const viewer = await currentViewer();
  return viewer ? { userId: viewer.userId, locale, propertyId } : null;
}

/** The Organization a Property belongs to, from the section the viewer can open. */
async function organizationOf(
  userId: string,
  propertyId: string,
): Promise<string | null> {
  const section = await getComposition().core.featureConfiguration(
    userId,
    propertyId,
  );
  return section?.organizationId ?? null;
}

export async function saveDefaultLocale(
  _previous: FeatureOutcome,
  form: FormData,
): Promise<FeatureOutcome> {
  const asked = await request(form);
  if (!asked) return { status: "signedOut" };
  const locale = text(form, "defaultLocale");
  if (!(DEFAULT_LOCALES as readonly string[]).includes(locale)) {
    return { status: "refused", refusal: "unknown" };
  }
  try {
    const organizationId = await organizationOf(asked.userId, asked.propertyId);
    if (!organizationId) return { status: "refused", refusal: "refused" };
    const { changed } = await getComposition().core.setDefaultLocale(
      asked.userId,
      { organizationId, locale, reason: text(form, "reason") },
    );
    revalidatePath(`/${asked.locale}/configuration`);
    return { status: changed ? "saved" : "unchanged" };
  } catch (error: unknown) {
    return failed("default_locale", { propertyId: asked.propertyId }, error);
  }
}

export async function saveCapability(
  _previous: FeatureOutcome,
  form: FormData,
): Promise<FeatureOutcome> {
  const asked = await request(form);
  if (!asked) return { status: "signedOut" };
  try {
    await getComposition().core.setCapabilityEnabled(asked.userId, {
      propertyId: asked.propertyId,
      moduleKey: text(form, "moduleKey"),
      capabilityKey: text(form, "capabilityKey"),
      enabled: text(form, "enabled") === "true",
      reason: text(form, "reason"),
    });
    // Switching a capability changes the rail and every screen's gate.
    revalidatePath(`/${asked.locale}`, "layout");
    return { status: "saved" };
  } catch (error: unknown) {
    return failed(
      "capability",
      { propertyId: asked.propertyId, capability: text(form, "capabilityKey") },
      error,
    );
  }
}

function valueOf(form: FormData): SettingValue | null | "invalid" {
  const type = text(form, "valueType");
  const raw = text(form, "value");
  if (text(form, "clear") === "true" || raw.trim() === "") return null;
  if (type === "boolean") {
    return raw === "true" ? true : raw === "false" ? false : "invalid";
  }
  if (type === "integer") {
    return /^-?\d{1,9}$/.test(raw.trim()) ? Number(raw.trim()) : "invalid";
  }
  return raw.trim();
}

export async function saveFeatureValue(
  _previous: FeatureOutcome,
  form: FormData,
): Promise<FeatureOutcome> {
  const asked = await request(form);
  if (!asked) return { status: "signedOut" };
  const scope = text(form, "scope");
  const value = valueOf(form);
  if (
    !(CONFIGURATION_SCOPES as readonly string[]).includes(scope) ||
    value === "invalid"
  ) {
    return { status: "refused", refusal: "invalid_value" };
  }
  try {
    const organizationId = await organizationOf(asked.userId, asked.propertyId);
    if (!organizationId) return { status: "refused", refusal: "refused" };
    const scopeKey = text(form, "scopeKey").trim();
    await getComposition().core.setFeatureValue(asked.userId, {
      scope: scope as ConfigurationScope,
      organizationId,
      propertyId: scope === "organization" ? null : asked.propertyId,
      scopeKey: scopeKey === "" ? null : scopeKey,
      configKey: text(form, "configKey"),
      value,
      reason: text(form, "reason"),
    });
    revalidatePath(`/${asked.locale}/configuration`);
    return { status: "saved" };
  } catch (error: unknown) {
    return failed(
      "setting",
      { propertyId: asked.propertyId, key: text(form, "configKey") },
      error,
    );
  }
}

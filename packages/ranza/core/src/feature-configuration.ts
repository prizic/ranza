import { withOrganizationContext } from "@ranza/db";
import {
  CONFIGURATION_CAPABILITY,
  CONFIGURATION_MANAGE_PERMISSION,
} from "./contracts";
import type { CoreDeps } from "./ports";

/**
 * Feature Configuration (blueprint 8, ADR 0081): the Organization's default
 * language, the capabilities its Subscription lets it switch per Property, and
 * the registered settings that resolve down a chain of scopes.
 *
 * Every write is a database command that asks the gates itself and records who
 * and why (`app.set_organization_default_locale`,
 * `app.set_property_capability_enabled`, `app.set_feature_configuration`).
 * Nothing here decides who may. What this module owns is two reads that shape
 * the screen, and turning a refusal into a reason a form can word.
 */

export const DEFAULT_LOCALES = ["tr", "en", "ar"] as const;
export type DefaultLocale = (typeof DEFAULT_LOCALES)[number];

export const CONFIGURATION_SCOPES = [
  "organization",
  "property",
  "department",
  "outlet",
] as const;
export type ConfigurationScope = (typeof CONFIGURATION_SCOPES)[number];

export type SettingValue = boolean | number | string;

/** A reason for a change the audit record accepts is three to two thousand characters. */
export const REASON_MIN = 3;
export const REASON_MAX = 2000;

export interface PanelCapability {
  moduleKey: string;
  capabilityKey: string;
  enabled: boolean;
  /** False for Today and Configuration, whose absence would lock the Organization out. */
  canSwitchOff: boolean;
}

export interface RegisteredSetting {
  key: string;
  type: "boolean" | "integer" | "time" | "text";
  min: number | null;
  max: number | null;
  maxLength: number | null;
  scopes: readonly ConfigurationScope[];
  /** The system default the chain ends in. */
  fallback: SettingValue;
  /** What this Property resolves to now, with no department or outlet. */
  effective: SettingValue;
  /** Every value set at any scope that reaches this Property. */
  values: readonly {
    scope: ConfigurationScope;
    scopeKey: string | null;
    value: SettingValue;
  }[];
}

/** What the Feature Configuration section draws for one Property. */
export interface FeatureConfiguration {
  organizationId: string;
  propertyId: string;
  defaultLocale: DefaultLocale;
  /** `configuration.manage` here; the commands ask again, with every gate. */
  mayManage: boolean;
  /** Reach to every Property, which the Organization-wide language and values need. */
  mayManageOrganization: boolean;
  /** ONLY modules the Organization holds an active Entitlement for. */
  capabilities: readonly PanelCapability[];
  settings: readonly RegisteredSetting[];
}

export type FeatureRefusal =
  /** A permission, reach or gate the database said no to. */
  | "refused"
  /** A module the Subscription does not include. */
  | "not_entitled"
  /** A capability the Workspace cannot switch off. */
  | "cannot_switch_off"
  /** Not a capability, a setting or a scope the product knows. */
  | "unknown"
  /** A scope the setting cannot be held at. */
  | "scope_not_allowed"
  /** A value outside the setting's type or range. */
  | "invalid_value"
  /** A reason the audit record would not accept. */
  | "invalid_reason";

export class FeatureConfigurationError extends Error {
  constructor(readonly refusal: FeatureRefusal) {
    super(`the configuration change was refused: ${refusal}`);
    this.name = "FeatureConfigurationError";
  }
}

const SQLSTATE_REFUSALS: readonly [string, FeatureRefusal][] = [
  ["RZW02", "unknown"],
  ["RZW03", "not_entitled"],
  ["RZW04", "cannot_switch_off"],
  ["RZW05", "scope_not_allowed"],
  ["RZW06", "invalid_value"],
  ["42501", "refused"],
  ["22023", "unknown"],
];

function raised(error: unknown, code: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  const { meta, message } = error as {
    meta?: { driverAdapterError?: { cause?: { code?: unknown } } };
    message?: unknown;
  };
  return (
    meta?.driverAdapterError?.cause?.code === code ||
    (typeof message === "string" && message.includes(code))
  );
}

function refusalOf(error: unknown): FeatureConfigurationError | null {
  const match = SQLSTATE_REFUSALS.find(([code]) => raised(error, code));
  return match ? new FeatureConfigurationError(match[1]) : null;
}

function reasonOf(reason: string): string {
  const trimmed = reason.trim();
  const length = [...trimmed].length;
  if (length < REASON_MIN || length > REASON_MAX) {
    throw new FeatureConfigurationError("invalid_reason");
  }
  return trimmed;
}

interface SettingRow {
  key: string;
  type: RegisteredSetting["type"];
  min: number | null;
  max: number | null;
  maxLength: number | null;
  scopes: ConfigurationScope[];
  fallback: SettingValue;
  effective: SettingValue;
}

interface ValueRow {
  key: string;
  scope: ConfigurationScope;
  scopeKey: string | null;
  value: SettingValue;
}

function isLocale(value: string): value is DefaultLocale {
  return (DEFAULT_LOCALES as readonly string[]).includes(value);
}

export function createFeatureConfiguration(deps: CoreDeps) {
  /**
   * The section for one Property, or null when the viewer cannot see the
   * Property's Configuration at all (any gate, or no reach).
   */
  async function featureConfiguration(
    userId: string,
    propertyId: string,
  ): Promise<FeatureConfiguration | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const [scope] = await tx.$queryRaw<
        {
          organizationId: string;
          defaultLocale: string;
          mayManage: boolean;
          mayManageOrganization: boolean;
        }[]
      >`
        select property.organization_id as "organizationId",
               organization.default_locale as "defaultLocale",
               app.has_organization_permission(
                 property.organization_id, ${CONFIGURATION_MANAGE_PERMISSION})
                 as "mayManage",
               (app.has_organization_permission(
                  property.organization_id, ${CONFIGURATION_MANAGE_PERMISSION})
                and app.has_organization_wide_reach(property.organization_id))
                 as "mayManageOrganization"
          from public.properties as property
          join public.organizations as organization
            on organization.id = property.organization_id
         where property.id = ${propertyId}::uuid
           and app.can_use_capability(
                 property.id,
                 ${CONFIGURATION_CAPABILITY.moduleKey},
                 ${CONFIGURATION_CAPABILITY.capabilityKey})
      `;
      if (!scope) return null;

      // Entitled modules only: a module the Organization does not hold is not
      // listed, not greyed out (blueprint 4.6). An Entitlement that is not
      // active is the same as none.
      const capabilities = await tx.$queryRaw<PanelCapability[]>`
        select catalogue.module_key as "moduleKey",
               catalogue.capability_key as "capabilityKey",
               coalesce(switch.enabled, false) as "enabled",
               catalogue.can_be_switched_off as "canSwitchOff"
          from public.capability_catalogue as catalogue
          join public.entitlements as entitlement
            on entitlement.module_key = catalogue.module_key
           and entitlement.organization_id = ${scope.organizationId}::uuid
           and entitlement.status = 'active'
          left join public.property_capabilities as switch
            on switch.property_id = ${propertyId}::uuid
           and switch.capability_key = catalogue.capability_key
         order by catalogue.module_key, catalogue.capability_key
      `;

      const settings = await tx.$queryRaw<SettingRow[]>`
        select key.config_key as "key", key.value_type as "type",
               key.min_value as "min", key.max_value as "max",
               key.max_length as "maxLength",
               key.allowed_scopes as "scopes",
               key.default_json as "fallback",
               app.resolve_feature_configuration(
                 ${propertyId}::uuid, key.config_key) as "effective"
          from public.feature_configuration_keys as key
         order by key.config_key
      `;
      const values = await tx.$queryRaw<ValueRow[]>`
        select configuration.config_key as "key",
               configuration.scope_type as "scope",
               configuration.scope_key as "scopeKey",
               configuration.value_json as "value"
          from public.feature_configurations as configuration
         where configuration.organization_id = ${scope.organizationId}::uuid
           and configuration.value_json is not null
           and (configuration.scope_type = 'organization'
                or configuration.property_id = ${propertyId}::uuid)
         order by configuration.config_key, configuration.scope_type,
                  configuration.scope_key nulls first
      `;

      return {
        organizationId: scope.organizationId,
        propertyId,
        defaultLocale: isLocale(scope.defaultLocale)
          ? scope.defaultLocale
          : "tr",
        mayManage: scope.mayManage,
        mayManageOrganization: scope.mayManageOrganization,
        capabilities,
        settings: settings.map((setting) => ({
          ...setting,
          values: values
            .filter((value) => value.key === setting.key)
            .map(({ scope: valueScope, scopeKey, value }) => ({
              scope: valueScope,
              scopeKey,
              value,
            })),
        })),
      };
    });
  }

  async function setDefaultLocale(
    userId: string,
    input: { organizationId: string; locale: string; reason: string },
  ): Promise<{ changed: boolean }> {
    const reason = reasonOf(input.reason);
    if (!isLocale(input.locale)) throw new FeatureConfigurationError("unknown");
    try {
      return await withOrganizationContext(deps.db, { userId }, async (tx) => {
        const [row] = await tx.$queryRaw<{ changed: boolean }[]>`
          select changed from app.set_organization_default_locale(
            ${input.organizationId}::uuid, ${input.locale}, ${reason})
        `;
        return { changed: row?.changed === true };
      });
    } catch (error: unknown) {
      throw refusalOf(error) ?? error;
    }
  }

  async function setCapabilityEnabled(
    userId: string,
    input: {
      propertyId: string;
      moduleKey: string;
      capabilityKey: string;
      enabled: boolean;
      reason: string;
    },
  ): Promise<void> {
    const reason = reasonOf(input.reason);
    try {
      await withOrganizationContext(deps.db, { userId }, async (tx) => {
        await tx.$queryRaw`
          select * from app.set_property_capability_enabled(
            ${input.propertyId}::uuid, ${input.moduleKey},
            ${input.capabilityKey}, ${input.enabled}, ${reason})
        `;
      });
    } catch (error: unknown) {
      throw refusalOf(error) ?? error;
    }
  }

  /** A null value clears the setting at that scope: the row stays, nothing is deleted. */
  async function setFeatureValue(
    userId: string,
    input: {
      scope: ConfigurationScope;
      organizationId: string;
      propertyId: string | null;
      scopeKey: string | null;
      configKey: string;
      value: SettingValue | null;
      reason: string;
    },
  ): Promise<void> {
    const reason = reasonOf(input.reason);
    try {
      await withOrganizationContext(deps.db, { userId }, async (tx) => {
        await tx.$queryRaw`
          select * from app.set_feature_configuration(
            ${input.scope}, ${input.organizationId}::uuid,
            ${input.propertyId}::uuid, ${input.scopeKey}, ${input.configKey},
            ${input.value === null ? null : JSON.stringify(input.value)}::jsonb,
            ${reason})
        `;
      });
    } catch (error: unknown) {
      throw refusalOf(error) ?? error;
    }
  }

  return {
    featureConfiguration,
    setDefaultLocale,
    setCapabilityEnabled,
    setFeatureValue,
  };
}

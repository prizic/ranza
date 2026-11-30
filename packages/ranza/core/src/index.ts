export { createCoreModule } from "./module";
export {
  CONFIGURATION_SCOPES,
  DEFAULT_LOCALES,
  FeatureConfigurationError,
  REASON_MAX,
  REASON_MIN,
  type ConfigurationScope,
  type DefaultLocale,
  type FeatureConfiguration,
  type FeatureRefusal,
  type PanelCapability,
  type RegisteredSetting,
  type SettingValue,
} from "./feature-configuration";
export type { CoreModule } from "./module";
export type { CoreDeps } from "./ports";
export {
  AUDIT_READ_PERMISSION,
  CONFIGURATION_CAPABILITY,
  CONFIGURATION_MANAGE_PERMISSION,
  ConfigurationClosedDayError,
  ConfigurationCurrencyFixedError,
  ConfigurationInputError,
  ConfigurationRefusedError,
  ConfigurationStaleError,
  GENDERS,
  OPERATING_MODELS,
  PLATFORM_CORE_MODULE,
  TODAY_CAPABILITY,
} from "./contracts";
export type {
  AuditEntry,
  AuditFilters,
  AuditPage,
  BillingNotice,
  BusinessDatePreview,
  CapabilityProperties,
  Denial,
  DenialQuestion,
  ConfigurationField,
  Gender,
  OperatingModel,
  OrganizationNameInput,
  PropertySettings,
  PropertySettingsInput,
  SettingsSaved,
  CapabilityRef,
  EntitledProperty,
  PermissionGate,
  WorkingDay,
} from "./contracts";
export type { AuditLocation, AuditNames } from "./audit-log";
export { MIN_SEARCH_LENGTH, SEARCH_MATCH_LIMIT } from "./audit-log";
export {
  ONBOARDING_STATUSES,
  ONBOARDING_STEPS,
  OnboardingRefusedError,
} from "./onboarding";
export type {
  OnboardingChecklist,
  OnboardingStatus,
  OnboardingStep,
  OnboardingStepKey,
} from "./onboarding";

import "server-only";
import {
  DEFAULT_CAPABILITIES,
  DEFAULT_ENTITLEMENTS,
  ENTITLEMENT_MODULES,
  MAXIMUM_REASON_LENGTH,
  MINIMUM_REASON_LENGTH,
  PROPERTY_CAPABILITIES,
} from "@ranza/control-plane";

/**
 * What a form needs to know that the Control Plane module decides: which
 * modules and capabilities exist, what a new Organization gets by default, and
 * how long a reason must be. Re-exported here because a page reaches a module
 * only through `src/server/`, and handed to client components as props so that
 * the module — which opens a database client — never enters a browser bundle.
 */
export const catalogue = {
  modules: ENTITLEMENT_MODULES,
  capabilities: PROPERTY_CAPABILITIES,
  defaultModules: DEFAULT_ENTITLEMENTS,
  defaultCapabilities: DEFAULT_CAPABILITIES,
  reasonMin: MINIMUM_REASON_LENGTH,
  reasonMax: MAXIMUM_REASON_LENGTH,
} as const;

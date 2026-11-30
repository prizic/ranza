import type { SupportedLocale } from "@ranza/i18n";
import { messages } from "../messages";

/**
 * The words for a catalogue key, resolved on the server and handed to a client
 * component as a prop, so the catalogue crosses once and no client has to index
 * the message tree by a string. A key this build has no words for — a module the
 * database knows and the catalogue does not — is shown as itself, not hidden.
 */
export function moduleLabel(locale: SupportedLocale, key: string): string {
  return (messages[locale].moduleNames as Record<string, string>)[key] ?? key;
}

export function capabilityLabel(locale: SupportedLocale, key: string): string {
  return (
    (messages[locale].capabilityNames as Record<string, string>)[key] ?? key
  );
}

export interface Labelled {
  key: string;
  label: string;
}

export const modulesLabelled = (
  locale: SupportedLocale,
  keys: readonly string[],
): Labelled[] => keys.map((key) => ({ key, label: moduleLabel(locale, key) }));

export const capabilitiesLabelled = (
  locale: SupportedLocale,
  keys: readonly string[],
): Labelled[] =>
  keys.map((key) => ({ key, label: capabilityLabel(locale, key) }));

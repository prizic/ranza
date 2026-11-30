import { getRequestConfig } from "next-intl/server";
import {
  defaultLocale,
  isSupportedLocale,
  type SupportedLocale,
} from "@ranza/i18n";
import { messages, type Messages } from "../messages";

/**
 * Where next-intl gets the copy for a request. The catalogue is TypeScript so a
 * language missing a string is a compile error (ADR 0023). The `[locale]`
 * segment is unvalidated here, so an unsupported one falls back to the default
 * rather than throwing: the layout is where it becomes a 404.
 */
export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale: SupportedLocale = isSupportedLocale(requested)
    ? requested
    : defaultLocale;
  return { locale, messages: messages[locale] };
});

declare module "next-intl" {
  interface AppConfig {
    Locale: SupportedLocale;
    Messages: Messages;
  }
}

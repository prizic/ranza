/**
 * Where the public storefront is served while the browser tests run: a server
 * of its own beside the Workspace's and the Portal's, started by
 * `playwright.config.ts`.
 *
 * `STOREFRONT_URL` moves it, and an address that names no port gets the
 * storefront's own (3003, as `pnpm dev` serves it) rather than the scheme's.
 */
export const DEFAULT_STOREFRONT_PORT = "3003";

export function storefrontUrl(
  configured: string | undefined = process.env.STOREFRONT_URL,
): string {
  const url = new URL(
    configured ?? `http://localhost:${DEFAULT_STOREFRONT_PORT}`,
  );
  if (!url.port) url.port = DEFAULT_STOREFRONT_PORT;
  return url.origin;
}

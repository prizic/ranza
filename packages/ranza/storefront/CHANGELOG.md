# Changelog

All notable changes to `@ranza/direct-booking` will be documented in this file.

## 0.0.0

- Lane 5A (ADR 0082): publish a Property's page (`saveListing`, `listingSettings`), resolve it by slug or verified custom domain (`resolveProperty`, `listProperties`), search availability with exact prices, book idempotently with refusals as values, take demo requests and Property inquiries. `createTurnstileVerifier` is an optional anti-bot check with a timeout that fails closed.

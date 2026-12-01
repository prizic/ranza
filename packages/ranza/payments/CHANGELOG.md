# Changelog

All notable changes to `@ranza/payments` will be documented in this file.

## 0.0.0

- Initial release (ADR 0084, Proposed): per-Property Stripe and iyzico gateways whose keys are encrypted with AES-256-GCM before they reach the database and are never readable back; payment intents separate from Folio lines; a verified provider delivery reconciled exactly once into one Folio payment, however often and however concurrently it is replayed.
- Stripe: Checkout Session creation with the intent as idempotency key; `Stripe-Signature` verification (HMAC-SHA256 of `t.body`, constant time, five-minute tolerance, any one of several `v1`).
- iyzico: hosted checkout form creation (IYZWSv2); `X-IYZ-SIGNATURE-V3` verification for direct and checkout-form notifications; a success is confirmed by asking iyzico what the token paid, because the notification names no amount.
- A resilient transport (timeout, bounded retry, circuit breaker) that reports every failed attempt, and an in-memory sandbox transport.

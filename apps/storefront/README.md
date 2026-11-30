# storefront

The public site (port 3003): no account, no session. On the product's own
address it says what Ranza runs and takes a demo request. On a published
Property's page it shows the rooms that are free for the nights asked, with
their exact price, and books one. On a company's own verified domain
(`brand_custom_domains`, ADR 0081) it is that company's, drawn in its brand.

[ADR 0082](../../docs/adr/0082-public-storefront-and-direct-booking-engine.md)
says why; [`docs/features/storefront/`](../../docs/features/storefront/edge-cases.csv)
says what it owes. The module behind it is
[`@ranza/direct-booking`](../../packages/ranza/storefront/README.md).

| Address                     | What it is                                                        |
| --------------------------- | ----------------------------------------------------------------- |
| `/[locale]`                 | Product landing and demo request, or a company's Properties       |
| `/[locale]/p/[slug]`        | A Property: search is the query string, so a result can be shared |
| `/[locale]/p/[slug]/book`   | Checkout, then the confirmation in its place                      |
| `/api/health`, `/api/ready` | Liveness; readiness (the database role answers)                   |
| `/api/client-error`         | Where the page reports a failure it met (capped, rate limited)    |

## The boundary

One database role, `ranza_app` (`DATABASE_URL`), and no session. Every read and
write is a `SECURITY DEFINER` function that role was granted, over tables it has
no grant on. `src/server/composition.ts` is the only file that reads the
environment or opens a connection; start-up refuses a role that owns a table,
bypasses row-level security or is a superuser. `DIRECT_URL` and
`AUTH_DATABASE_URL` are not read at all.

The caller's address is read from the rightmost `X-Forwarded-For` entry, which is
what the one reverse proxy in front of this application saw; it is hashed with
`STOREFRONT_CALLER_SALT` before it reaches the database.

## Configuration

| Variable                                      | Required | Meaning                                                 |
| --------------------------------------------- | -------- | ------------------------------------------------------- |
| `DATABASE_URL`                                | yes      | The runtime role (`ranza_app`), never the migration one |
| `TURNSTILE_SECRET_KEY` + `TURNSTILE_SITE_KEY` | no       | Both or neither: an anti-bot challenge on the forms     |
| `STOREFRONT_CALLER_SALT`                      | no       | Mixed into the hash of a caller's address               |
| `LOG_LEVEL`                                   | no       | `debug`, `info`, `warn`, `error`                        |

## Running it

```sh
pnpm --filter @ranza/storefront dev   # http://localhost:3003
```

Publish a demo Property first: `pnpm db:seed:dev` publishes `deniz-otel-kadikoy`,
then open `/en/p/deniz-otel-kadikoy`.

## Observability

Every booking and lead logs `storefront.booking` / `storefront.lead` with the
outcome, a count and the request id, and never a name, address or message.
Unexpected failures are logged with the error and the reference shown to the
visitor. The page reports uncaught errors and error-boundary hits to
`/api/client-error`. Counters: `storefront.bookings`, `storefront.leads`,
`client.errors`, `http.request_errors`.

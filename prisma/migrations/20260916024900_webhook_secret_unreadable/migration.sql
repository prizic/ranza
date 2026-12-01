-- A signing secret that is encrypted at rest and cannot be read back (ADR 0085).
--
-- The worker decrypts a secret before it signs. When it cannot (the key is not
-- configured, the key is the wrong one, or the stored text was altered), it must
-- not send: signing with the ciphertext would give the receiver a signature it
-- could never verify, and silently skipping would leave the delivery leased and
-- tried again forever. It records a permanent failure with its own code, so an
-- operator sees the reason in the failed-operations list and not a guess.
--
-- The vocabulary is one CHECK constraint; this adds a code to it and nothing
-- else. Written to be safe to apply anywhere: the constraint is dropped if it is
-- there and added back with the longer list.

alter table public.webhook_deliveries
  drop constraint if exists webhook_deliveries_failure_check;

alter table public.webhook_deliveries
  add constraint webhook_deliveries_failure_check
    check (last_failure is null
           or last_failure in ('http_error', 'timeout', 'connection_failed',
                               'tls_failed', 'blocked_address', 'invalid_target',
                               'redirect_refused', 'source_mismatch',
                               'secret_unreadable'));

-- The message queue, the record of each attempt, and the role that sends.
--
-- Three claims pull in different directions. A request may enqueue into its own
-- Organization and read the state of delivery there, and may never read a body,
-- because a body can carry a link that works as a credential. The worker may
-- send any Organization's mail and may touch nothing else: it holds no grant on
-- either table, so everything it does goes through three functions that name
-- its worker context first. And an attempt, once recorded, is never rewritten.
--
-- Every assertion here was checked by breaking the thing it asserts — dropping
-- a policy, widening a column grant, restoring the PUBLIC execute grant,
-- dropping the trigger, removing the lease check from record_attempt — and
-- confirming it went red. The sabotage record is in
-- docs/features/notifications/edge-cases.csv, against the row each belongs to.
--
-- `now()` is frozen for the length of this transaction, so a message made due
-- is made due by setting next_attempt_at to now(), and an expired lease is one
-- set to a minute before it.
begin;
select plan(95);

-- ---------------------------------------------------------------------------
-- Fixture: two Organizations, and a Staff Member who lacks the permission
-- ---------------------------------------------------------------------------

insert into public.users (id, email) values
  ('a1000000-0000-4000-8000-000000000001', 'nt-viewer-a@example.test'),
  ('a1000000-0000-4000-8000-000000000002', 'nt-viewer-b@example.test'),
  ('a1000000-0000-4000-8000-000000000003', 'nt-nothing-a@example.test'),
  ('a1000000-0000-4000-8000-000000000004', 'nt-outsider@example.test');

insert into public.organizations (id, name, status) values
  ('a2000000-0000-4000-8000-000000000001', 'Notifications Org A', 'active'),
  ('a2000000-0000-4000-8000-000000000002', 'Notifications Org B', 'active');

insert into public.staff_roles (id, scope_id, organization_id, key, name, permissions) values
  ('a3000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'nt_viewer', 'Viewer', array['integrations.view']),
  ('a3000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000002', 'nt_viewer', 'Viewer', array['integrations.view']),
  ('a3000000-0000-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'nt_nothing', 'Nothing', array[]::text[]);

insert into public.organization_memberships (organization_id, user_id, role, role_scope_id, access_scope) values
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000001', 'nt_viewer', 'a2000000-0000-4000-8000-000000000001', 'organization_wide'),
  ('a2000000-0000-4000-8000-000000000002', 'a1000000-0000-4000-8000-000000000002', 'nt_viewer', 'a2000000-0000-4000-8000-000000000002', 'organization_wide'),
  ('a2000000-0000-4000-8000-000000000001', 'a1000000-0000-4000-8000-000000000003', 'nt_nothing', 'a2000000-0000-4000-8000-000000000001', 'organization_wide');

-- Laid down by the owner so the assertions have ids to name. `due` is ready now.
insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, subject, body_text, idempotency_key)
values
  ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001',
   'email', 'one@example.test', 'en', 'staff_invitation', 'Subject', 'Body with a secret-link-token', 'seed:one'),
  ('a4000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000002',
   'email', 'two@example.test', 'tr', 'staff_invitation', 'Konu', 'Gövde', 'seed:two');

-- ---------------------------------------------------------------------------
-- What the queue will and will not hold
-- ---------------------------------------------------------------------------

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'fax', 'x@example.test', 'en', 'k', 'b', 'k1')$$,
  '23514', NULL,
  'NT-S1-01: a channel is email, sms or in_app');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'fr', 'k', 'b', 'k2')$$,
  '23514', NULL,
  'NT-S1-02: a locale is one the product speaks');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'Staff Invitation', 'b', 'k3')$$,
  '23514', NULL,
  'NT-S1-03: a template key is a lower-case token, so failures stay groupable');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'k', '   ', 'k4')$$,
  '23514', NULL,
  'NT-S1-04: a message with nothing to say is not queued');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', '', 'en', 'k', 'b', 'k5')$$,
  '23514', NULL,
  'NT-S1-04: nor one with nobody to tell');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, status)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'k', 'b', 'k6', 'sent')$$,
  '23514', NULL,
  'NT-S1-05: a message cannot be born sent: sent carries the time it was sent');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, status)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'k', 'b', 'k7', 'sending')$$,
  '23514', NULL,
  'NT-S1-05: nor sending without a lease, which is how a crash is found');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, attempts, max_attempts)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'k', 'b', 'k8', 3, 2)$$,
  '23514', NULL,
  'NT-S1-05: attempts never exceed the limit');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'again@example.test', 'en', 'k', 'b', 'seed:one')$$,
  '23505', NULL,
  'NT-S1-06: one idempotency key in one Organization is one message');

select lives_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000002', 'email', 'x@example.test', 'en', 'k', 'b', 'seed:one')$$,
  'NT-S1-06: and the same key in another Organization is its own message');

select throws_ok(
  $$delete from notifications.messages where id = 'a4000000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'NT-S1-07: a message is never removed, even by the owner: a dead letter is the only evidence');

select throws_ok(
  $$truncate notifications.messages cascade$$,
  '42501', NULL,
  'NT-S1-07: nor truncated');

-- ---------------------------------------------------------------------------
-- Attempts are an append-only record
-- ---------------------------------------------------------------------------

insert into notifications.delivery_attempts
  (id, message_id, organization_id, attempt_number, outcome, provider_status, error_summary, duration_ms)
values
  ('a5000000-0000-4000-8000-000000000001', 'a4000000-0000-4000-8000-000000000001',
   'a2000000-0000-4000-8000-000000000001', 1, 'retryable', '503', 'provider unavailable', 12);

select throws_ok(
  $$update notifications.delivery_attempts set outcome = 'sent' where id = 'a5000000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'NT-S1-08: an attempt is never rewritten, even by the owner');

select throws_ok(
  $$delete from notifications.delivery_attempts where id = 'a5000000-0000-4000-8000-000000000001'$$,
  '42501', NULL,
  'NT-S1-08: nor deleted');

select throws_ok(
  $$truncate notifications.delivery_attempts$$,
  '42501', NULL,
  'NT-S1-08: nor truncated');

select throws_ok(
  $$insert into notifications.delivery_attempts (message_id, organization_id, attempt_number, outcome)
    values ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 2, 'permanent')$$,
  '23514', NULL,
  'NT-S1-09: a failed attempt names why, or the history says nothing');

select throws_ok(
  $$insert into notifications.delivery_attempts (message_id, organization_id, attempt_number, outcome, error_summary)
    values ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 1, 'retryable', 'twice')$$,
  '23505', NULL,
  'NT-S1-09: an attempt number is recorded once');

select throws_ok(
  $$insert into notifications.delivery_attempts (message_id, organization_id, attempt_number, outcome, error_summary)
    values ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 5, 'retryable', 'x')$$,
  '23503', NULL,
  'NT-S1-10: an attempt cannot name a message of another Organization');

-- ---------------------------------------------------------------------------
-- A request enqueues into its own Organization
-- ---------------------------------------------------------------------------

set local role ranza_app;

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'k', 'b', 'req:none')$$,
  '42501', NULL,
  'NT-S1-11: without request context nothing is enqueued: a null acting user denies rather than widens');

select app.set_request_context('a1000000-0000-4000-8000-000000000001');

select lives_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, subject, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'staff_invitation', 'S', 'B', 'req:first')$$,
  'NT-S1-11: a Staff Member enqueues into an Organization they belong to');

select lives_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, subject, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'staff_invitation', 'S', 'B', 'req:first')
    on conflict (organization_id, idempotency_key) do nothing$$,
  'NT-S1-12: enqueueing the same key again is not an error');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000002', 'email', 'req@example.test', 'en', 'k', 'b', 'req:other')$$,
  '42501', NULL,
  'NT-S1-13: and not into one they do not');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, status)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'k', 'b', 'req:status', 'queued')$$,
  '42501', NULL,
  'NT-S1-14: a request names the message and nothing of its state: no grant on status');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, max_attempts)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'k', 'b', 'req:max', 20)$$,
  '42501', NULL,
  'NT-S1-14: nor give itself more attempts');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, next_attempt_at)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'req@example.test', 'en', 'k', 'b', 'req:when', now() + interval '10 years')$$,
  '42501', NULL,
  'NT-S1-14: nor defer a message for ever');

select lives_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    select 'a2000000-0000-4000-8000-000000000001', 'sms', '+905550000000', 'tr', 'overdue_instalment_alert', 'Sms', 'req:sms'$$,
  'NT-S1-11: a message with no subject and no html is a message');

-- ---------------------------------------------------------------------------
-- A request reads the state of delivery, never the words
-- ---------------------------------------------------------------------------

select is(
  (select count(*)::int from notifications.messages),
  3,
  'NT-S1-15: somebody holding integrations.view reads their Organization''s three messages');

select is_empty(
  $$select 1 from notifications.messages where organization_id = 'a2000000-0000-4000-8000-000000000002'$$,
  'NT-S1-15: and none of another Organization''s');

select throws_ok(
  $$select body_text from notifications.messages$$,
  '42501', NULL,
  'NT-S1-16: no body is readable by a request: it may carry a link that works as a credential');

select throws_ok(
  $$select body_html from notifications.messages$$,
  '42501', NULL,
  'NT-S1-16: html included');

select throws_ok(
  $$select lease_id from notifications.messages$$,
  '42501', NULL,
  'NT-S1-16: nor the lease the worker holds');

select throws_ok(
  $$select provider_message_id from notifications.messages$$,
  '42501', NULL,
  'NT-S1-16: nor the provider''s reference');

select throws_ok(
  $$update notifications.messages set status = 'sent'$$,
  '42501', NULL,
  'NT-S1-17: a request cannot move a message through its states');

select throws_ok(
  $$delete from notifications.messages$$,
  '42501', NULL,
  'NT-S1-17: nor remove one');

select is(
  (select count(*)::int from notifications.delivery_attempts),
  1,
  'NT-S1-15: the attempts of its own Organization are readable');

select throws_ok(
  $$insert into notifications.delivery_attempts (message_id, organization_id, attempt_number, outcome, error_summary)
    values ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 9, 'retryable', 'forged')$$,
  '42501', NULL,
  'NT-S1-17: a request cannot write history');

select throws_ok(
  $$select * from notifications.due_messages(10, array['email'])$$,
  '42501', NULL,
  'NT-S1-18: a request cannot ask what is due across Organizations');

select throws_ok(
  $$select * from notifications.claim_message('a4000000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'NT-S1-18: nor lease a message and read its body');

select throws_ok(
  $$select notifications.record_attempt('a4000000-0000-4000-8000-000000000001', gen_random_uuid(), 'sent', '202', 'x', null, 1, null)$$,
  '42501', NULL,
  'NT-S1-18: nor record an outcome');

select throws_ok(
  $$select app.set_worker_context('a2000000-0000-4000-8000-000000000002', 'probe')$$,
  '42501', NULL,
  'NT-S1-18: nor give itself worker scope');

reset role;

-- The viewer of Organization B, and a Staff Member who may enqueue but not read.
set local role ranza_app;
select app.set_request_context('a1000000-0000-4000-8000-000000000002');

select is(
  (select count(*)::int from notifications.messages where organization_id = 'a2000000-0000-4000-8000-000000000001'),
  0,
  'NT-S1-15: the viewer of another Organization reads none of A''s messages');

select app.set_request_context('a1000000-0000-4000-8000-000000000003');

select is_empty(
  $$select id from notifications.messages$$,
  'NT-S1-19: a Staff Member without integrations.view reads no message of their own Organization');

select is_empty(
  $$select id from notifications.delivery_attempts$$,
  'NT-S1-19: nor an attempt');

select lives_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'quiet@example.test', 'ar', 'password_reset', 'b', 'req:quiet')$$,
  'NT-S1-19: though they may still cause one to be sent, because the command that asked already asked whether they may');

select app.set_request_context('a1000000-0000-4000-8000-000000000004');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'x@example.test', 'en', 'k', 'b', 'req:outsider')$$,
  '42501', NULL,
  'NT-S1-13: somebody who belongs to no Organization enqueues nowhere');

reset role;

select is(
  (select count(*)::int from notifications.messages
    where organization_id = 'a2000000-0000-4000-8000-000000000001'
      and idempotency_key = 'req:first'),
  1,
  'NT-S1-12: the repeated key left exactly one message');

-- ---------------------------------------------------------------------------
-- The worker holds no grant on either table
-- ---------------------------------------------------------------------------

set local role ranza_worker;
select set_config('app.user_id', '', true);
select set_config('app.worker_organization_id', '', true);

select throws_ok(
  $$select id from notifications.messages$$,
  '42501', NULL,
  'NT-S1-20: the worker cannot read the queue directly');

select throws_ok(
  $$update notifications.messages set status = 'sent'$$,
  '42501', NULL,
  'NT-S1-20: nor edit it');

select throws_ok(
  $$insert into notifications.messages (organization_id, channel, recipient, locale, template_key, body_text, idempotency_key)
    values ('a2000000-0000-4000-8000-000000000001', 'email', 'w@example.test', 'en', 'k', 'b', 'w:1')$$,
  '42501', NULL,
  'NT-S1-20: nor write into it');

select throws_ok(
  $$select id from notifications.delivery_attempts$$,
  '42501', NULL,
  'NT-S1-20: nor read the history');

select throws_ok(
  $$insert into notifications.delivery_attempts (message_id, organization_id, attempt_number, outcome, error_summary)
    values ('a4000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 7, 'retryable', 'forged')$$,
  '42501', NULL,
  'NT-S1-20: nor write it, except through record_attempt');

select throws_ok(
  $$select * from notifications.claim_message('a4000000-0000-4000-8000-000000000001')$$,
  '42501', NULL,
  'NT-S1-21: without a worker context nothing can be leased: null scope denies rather than widens');

select throws_ok(
  $$select notifications.record_attempt('a4000000-0000-4000-8000-000000000001', gen_random_uuid(), 'sent', '202', 'x', null, 1, null)$$,
  '42501', NULL,
  'NT-S1-21: nor recorded');

-- ---------------------------------------------------------------------------
-- What is due, and what the worker can do about it
-- ---------------------------------------------------------------------------

select set_eq(
  $$select message_id from notifications.due_messages(50, array['email'])
     where organization_id in ('a2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002')
       and message_id = 'a4000000-0000-4000-8000-000000000001'$$,
  array['a4000000-0000-4000-8000-000000000001'::uuid],
  'NT-S1-22: the worker is told which messages are due, across Organizations');

select is_empty(
  $$select message_id from notifications.due_messages(50, array['sms'])
     where message_id = 'a4000000-0000-4000-8000-000000000001'$$,
  'NT-S1-22: and only on the channels it has a way to send, so a channel that is down is not spent against');

reset role;

-- One message per story the worker can tell, so no story depends on another.
insert into notifications.messages
  (id, organization_id, channel, recipient, locale, template_key, body_text, idempotency_key, max_attempts)
values
  ('a4000000-0000-4000-8000-000000000003', 'a2000000-0000-4000-8000-000000000001', 'email', 'retry@example.test', 'en', 'k', 'b', 'w:retry', 3),
  ('a4000000-0000-4000-8000-000000000004', 'a2000000-0000-4000-8000-000000000001', 'email', 'bounce@example.test', 'en', 'k', 'b', 'w:permanent', 3),
  ('a4000000-0000-4000-8000-000000000005', 'a2000000-0000-4000-8000-000000000001', 'email', 'once@example.test', 'en', 'k', 'b', 'w:once', 1),
  ('a4000000-0000-4000-8000-000000000006', 'a2000000-0000-4000-8000-000000000001', 'email', 'crash@example.test', 'en', 'k', 'b', 'w:crash', 3),
  ('a4000000-0000-4000-8000-000000000007', 'a2000000-0000-4000-8000-000000000001', 'email', 'last@example.test', 'en', 'k', 'b', 'w:last', 1);

-- ---------------------------------------------------------------------------
-- A message is leased, tried, and settled
-- ---------------------------------------------------------------------------

set local role ranza_worker;
select app.set_worker_context('a2000000-0000-4000-8000-000000000001', 'notifications.test');

select is_empty(
  $$select * from notifications.claim_message('a4000000-0000-4000-8000-000000000002')$$,
  'NT-S1-23: a worker scoped to one Organization cannot lease another''s message');

select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000003')),
  1,
  'NT-S1-24: a due message is leased and the attempt is counted as it starts');

select is_empty(
  $$select * from notifications.claim_message('a4000000-0000-4000-8000-000000000003')$$,
  'NT-S1-24: a message under a live lease is not leased twice');

reset role;

select set_config('t.lease_retry_1',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000003'), true);

select is(
  (select status from notifications.messages where id = 'a4000000-0000-4000-8000-000000000003'),
  'sending',
  'NT-S1-24: it is sending while leased');

set local role ranza_worker;

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000003', gen_random_uuid(), 'sent', '202', 'x', null, 5, null)),
  null,
  'NT-S1-25: an outcome recorded under a lease the worker was not given records nothing');

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000003', current_setting('t.lease_retry_1')::uuid,
     'retryable', '503', null, 'provider unavailable', 40, 120)),
  'failed',
  'NT-S1-26: a retryable failure with attempts left schedules another');

select is_empty(
  $$select message_id from notifications.due_messages(50, array['email'])
     where message_id = 'a4000000-0000-4000-8000-000000000003'$$,
  'NT-S1-26: and it is not due again until the backoff has passed');

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000003', current_setting('t.lease_retry_1')::uuid,
     'sent', '202', 'late', null, 5, null)),
  null,
  'NT-S1-25: the lease is spent once an outcome is recorded');

reset role;

select ok(
  (select next_attempt_at > now() and status = 'failed' and claimed_until is null and lease_id is null
     from notifications.messages where id = 'a4000000-0000-4000-8000-000000000003'),
  'NT-S1-26: the message waits, failed, with its lease released');

select is(
  (select outcome || ':' || provider_status || ':' || error_summary
     from notifications.delivery_attempts where message_id = 'a4000000-0000-4000-8000-000000000003' and attempt_number = 1),
  'retryable:503:provider unavailable',
  'NT-S1-26: the attempt is kept, with what the provider said and not what it sent');

update notifications.messages set next_attempt_at = now()
 where id = 'a4000000-0000-4000-8000-000000000003';

set local role ranza_worker;

select set_eq(
  $$select message_id from notifications.due_messages(50, array['email'])
     where message_id = 'a4000000-0000-4000-8000-000000000003'$$,
  array['a4000000-0000-4000-8000-000000000003'::uuid],
  'NT-S1-26: after the backoff it is due again');

select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000003')),
  2,
  'NT-S1-26: and the second attempt is the second');

reset role;
select set_config('t.lease_retry_2',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000003'), true);
set local role ranza_worker;

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000003', current_setting('t.lease_retry_2')::uuid,
     'sent', '202', 'provider-ref-1', null, 31, null)),
  'sent',
  'NT-S1-27: an accepted message is sent');

reset role;

select ok(
  (select status = 'sent' and sent_at is not null and provider_message_id = 'provider-ref-1'
          and last_error is null and attempts = 2
     from notifications.messages where id = 'a4000000-0000-4000-8000-000000000003'),
  'NT-S1-27: with when it was sent, the provider''s reference, and no stale error');

select is(
  (select count(*)::int from notifications.delivery_attempts where message_id = 'a4000000-0000-4000-8000-000000000003'),
  2,
  'NT-S1-27: and both attempts are in the history');

set local role ranza_worker;

select is_empty(
  $$select message_id from notifications.due_messages(50, array['email'])
     where message_id = 'a4000000-0000-4000-8000-000000000003'$$,
  'NT-S1-27: a sent message is never due again');

-- A permanent refusal does not wait for its attempts to run out.
select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000004')),
  1,
  'NT-S1-28: another message is leased');

reset role;
select set_config('t.lease_permanent',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000004'), true);
set local role ranza_worker;

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000004', current_setting('t.lease_permanent')::uuid,
     'permanent', '550', null, 'mailbox does not exist', 22, null)),
  'dead_letter',
  'NT-S1-28: a permanent failure ends in the dead letter on the first attempt, with two left unspent');

-- A retryable failure on the last attempt is the end.
select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000005')),
  1,
  'NT-S1-29: a message allowed one attempt is leased');

reset role;
select set_config('t.lease_once',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000005'), true);
set local role ranza_worker;

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000005', current_setting('t.lease_once')::uuid,
     'retryable', '503', null, 'provider unavailable', 9, 60)),
  'dead_letter',
  'NT-S1-29: a retryable failure on the last attempt is a dead letter, not a wait');

-- ---------------------------------------------------------------------------
-- The database refuses what a worker's bug would send it
-- ---------------------------------------------------------------------------

select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000006')),
  1,
  'NT-S1-30: a message to try the refusals against is leased');

reset role;
select set_config('t.lease_crash_1',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000006'), true);
set local role ranza_worker;

select throws_ok(
  $$select notifications.record_attempt('a4000000-0000-4000-8000-000000000006', current_setting('t.lease_crash_1')::uuid,
      'delivered', '202', null, null, 1, null)$$,
  '22023', NULL,
  'NT-S1-30: an outcome is sent, retryable or permanent, and nothing else');

select throws_ok(
  $$select notifications.record_attempt('a4000000-0000-4000-8000-000000000006', current_setting('t.lease_crash_1')::uuid,
      'retryable', '503', null, null, 1, 60)$$,
  '22023', NULL,
  'NT-S1-30: a failure that does not say why is refused');

select throws_ok(
  $$select notifications.record_attempt('a4000000-0000-4000-8000-000000000006', current_setting('t.lease_crash_1')::uuid,
      'retryable', '503', null, 'down', 1, 100000)$$,
  '22023', NULL,
  'NT-S1-30: and a retry a century away is refused');

-- ---------------------------------------------------------------------------
-- A worker that dies is found by its lease ending
-- ---------------------------------------------------------------------------

reset role;
update notifications.messages set claimed_until = now() - interval '1 minute'
 where id = 'a4000000-0000-4000-8000-000000000006';
set local role ranza_worker;

select set_eq(
  $$select message_id from notifications.due_messages(50, array['email'])
     where message_id = 'a4000000-0000-4000-8000-000000000006'$$,
  array['a4000000-0000-4000-8000-000000000006'::uuid],
  'NT-S1-31: a message whose worker died is due again once its lease has passed');

select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000006')),
  2,
  'NT-S1-31: and is taken over as the next attempt');

reset role;

select is(
  (select provider_status || ':' || outcome from notifications.delivery_attempts
    where message_id = 'a4000000-0000-4000-8000-000000000006' and attempt_number = 1),
  'lease_expired:retryable',
  'NT-S1-31: the attempt that never reported is in the history, so it has no gap');

select set_config('t.lease_crash_2',
  (select lease_id::text from notifications.messages where id = 'a4000000-0000-4000-8000-000000000006'), true);

set local role ranza_worker;

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000006', current_setting('t.lease_crash_1')::uuid,
     'sent', '202', 'stale', null, 1, null)),
  null,
  'NT-S1-32: the worker that died, if it wakes, cannot overwrite what the next one is doing');

select app.set_worker_context('a2000000-0000-4000-8000-000000000002', 'notifications.test');

select is(
  (select notifications.record_attempt('a4000000-0000-4000-8000-000000000006', current_setting('t.lease_crash_2')::uuid,
     'sent', '202', 'wrong-org', null, 1, null)),
  null,
  'NT-S1-33: nor can a worker scoped to another Organization record against it, even holding the lease');

select app.set_worker_context('a2000000-0000-4000-8000-000000000001', 'notifications.test');

-- The same death on the last attempt is the end, not another try.
select is(
  (select attempt from notifications.claim_message('a4000000-0000-4000-8000-000000000007')),
  1,
  'NT-S1-34: a message allowed one attempt is leased and its worker dies');

reset role;
update notifications.messages set claimed_until = now() - interval '1 minute'
 where id = 'a4000000-0000-4000-8000-000000000007';
set local role ranza_worker;

select is_empty(
  $$select * from notifications.claim_message('a4000000-0000-4000-8000-000000000007')$$,
  'NT-S1-34: it is not leased a second time');

reset role;

select ok(
  (select status = 'dead_letter' and lease_id is null
     from notifications.messages where id = 'a4000000-0000-4000-8000-000000000007'),
  'NT-S1-34: it is a dead letter, so a message that kills its worker cannot be retried for ever');

select is(
  (select outcome from notifications.delivery_attempts
    where message_id = 'a4000000-0000-4000-8000-000000000007' and attempt_number = 1),
  'permanent',
  'NT-S1-34: and the history says the last attempt ended without an outcome');

-- ---------------------------------------------------------------------------
-- What each role is granted, read from the catalogue
-- ---------------------------------------------------------------------------

-- The catalogue and not a call, so an absent column is a row that is missing
-- rather than an error that stops the suite.
select set_eq(
  $$select column_name::text from information_schema.column_privileges
    where table_schema = 'notifications' and table_name = 'messages'
      and grantee = 'ranza_app' and privilege_type = 'INSERT'$$,
  array['organization_id', 'channel', 'recipient', 'locale', 'template_key',
        'subject', 'body_text', 'body_html', 'idempotency_key'],
  'NT-S1-14: a request''s insert is nine named columns and none of the message''s state');

select is_empty(
  $$select column_name from information_schema.column_privileges
    where table_schema = 'notifications' and table_name = 'messages'
      and grantee = 'ranza_app' and privilege_type = 'SELECT'
      and column_name in ('subject', 'body_text', 'body_html', 'lease_id',
                          'claimed_until', 'provider_message_id')$$,
  'NT-S1-16: no request role can read a body, a subject, a lease or the provider''s reference');

select is_empty(
  $$select 1 from information_schema.role_table_grants
    where table_schema = 'notifications'
      and grantee in ('ranza_worker', 'ranza_auth', 'PUBLIC')$$,
  'NT-S1-20: the worker, the credential role and PUBLIC hold no grant on either table');

-- claim_message and record_attempt each refuse without a worker context, and a
-- request cannot acquire one, so a PUBLIC execute grant on either goes unseen by
-- the calls above: the two reasons never diverge. The ACL is what says which
-- reason binds, so it is read directly. A null ACL is the PostgreSQL default,
-- which is EXECUTE for PUBLIC.
-- One function is a request's, on purpose: retry_dead_letter() puts a message
-- that gave up back in the queue, for somebody who manages the Organization's
-- integrations, and records who did (NT-DEF-06). It names that permission before
-- it reads anything, and it is the only one: the second assertion below pins it.
select is_empty(
  $$select p.proname::text from pg_proc as p
      join pg_namespace as n on n.oid = p.pronamespace
     where n.nspname = 'notifications' and p.prorettype <> 'trigger'::regtype
       and p.proname <> 'retry_dead_letter'
       and (p.proacl is null
            or exists (select 1 from aclexplode(p.proacl) as a
                        where a.privilege_type = 'EXECUTE'
                          and (a.grantee = 0
                               or a.grantee in (select oid from pg_roles
                                                 where rolname in ('ranza_app', 'ranza_auth')))))$$,
  'NT-S1-18: no function in the module but the one retry command is executable by PUBLIC, a request or the credential role');

select is(
  (select string_agg(p.proname::text, ',' order by p.proname) from pg_proc as p
     join pg_namespace as n on n.oid = p.pronamespace
    where n.nspname = 'notifications' and p.prorettype <> 'trigger'::regtype
      and has_function_privilege('ranza_app', p.oid, 'execute')),
  'retry_dead_letter',
  'NT-DEF-06: and that retry command is the only function of the module a request can call');

select is_empty(
  $$select 1 from information_schema.role_table_grants
    where table_schema = 'notifications' and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE')
      and grantee in ('ranza_app', 'ranza_worker', 'ranza_auth', 'PUBLIC')$$,
  'NT-S1-17: no runtime role holds an update, delete or truncate grant anywhere in the module');

set local role ranza_auth;

select throws_ok(
  $$select count(*) from notifications.messages$$,
  '42501', NULL,
  'NT-S1-20: the credential role cannot reach the schema at all');

reset role;

select * from finish();
rollback;

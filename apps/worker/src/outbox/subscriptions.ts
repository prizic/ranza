import type { OutboxSubscription } from "@ranza/platform-outbox";
import { depositEventRecordedSubscription } from "./deposit-event";
import { directBookingSubscription } from "./direct-booking";
import { folioLinePostedSubscription } from "./folio-line";
import { inventoryLowStockSubscription } from "./inventory-low-stock";
import { payrollRunReversedSubscription } from "./payroll-reversal";
import { payrollRunApprovedSubscription } from "./payroll-run";
import { roomDirtySubscription } from "./room-dirty";
import { roomMovedSubscription } from "./room-moved";
import { roomReturnedSubscription } from "./room-returned";
import { staffReachSubscription } from "./staff-reach";
import { webhookSubscriptions } from "./webhook-deliveries";

/**
 * Which consumer wants which event.
 *
 * One consumer per event below, and the last is one subscription per subscribable event.
 *
 *   - `staff.reach_changed` ends every session that Staff Member holds — the
 *     handler that makes Staff and permissions mean anything, because without
 *     it a role cut at nine keeps working until the session lapses.
 *   - `stay.checked_out` makes the room the Guest left dirty, which is the
 *     housekeeping lifecycle's first command (ADR 0029). It writes a status of
 *     its own table, not `accommodation_units.status`: whether a room needs
 *     cleaning and whether it is in service are two facts that coexist.
 *   - `stay.moved` makes the room a Guest was moved out of dirty, as a
 *     departure does (ADR 0039). It reads which room from the revision the
 *     event names, never from the payload.
 *   - `unit.returned_to_service` gives a room a maintenance request let go of
 *     the housekeeping status the Maintenance setting names (ADR 0032). The
 *     same table and the same shape as a departure, and the same later-word
 *     rule, so a room cleaned before the worker got there stays clean.
 *
 *   - `payroll.approved` posts the run to the general ledger: wages expense
 *     against salaries payable and the withholdings, derived from the run and
 *     its payslips and never from the payload (ADR 0078).
 *   - `payroll.reversed` posts the exact mirror of that entry for the reversal
 *     run, so a run that was undone is undone in the books too (ADR 0079).
 *   - `reservation.direct_booked` writes to the guest who booked on the
 *     storefront: a confirmation for an instant booking, a "we received your
 *     request" for one the Property still has to accept (SF-DEF-02).
 *   - `inventory.low_stock_reached` tells the people who reorder that an item
 *     is at or under its level, once per movement (INV-DEF-03).
 *   - every event an Organization can subscribe a webhook endpoint to is queued
 *     for delivery to each endpoint that asked for it (ADR 0045). The handler
 *     only queues; sending is `apps/worker/src/webhooks`, outside any
 *     transaction, because a slow receiver must not pin a connection.
 *
 * `stay.checked_in` is published and only webhooks consume it, and the other
 * candidates for `stay.checked_out` are still waiting for workflows that do
 * not exist, which blueprint section 13 forbids building ahead of:
 *
 *   - **Close the Folio on departure.** ADR 0015 is explicit that folio closure
 *     rules are blueprint 5.9's own concern and that a rule invented at this
 *     point would be inventing that workflow.
 *   - **Send the confirmation.** Notifications are blueprint 5.12 and there is
 *     no module. A provider, a template and a delivery record are three
 *     decisions, not a handler.
 *   - **Post the nightly room charge.** Not a handler: the close of the day
 *     posts each night, and check-out the nights no close reached (ADR 0038).
 *
 * The machinery landed before any of them on purpose. The lease, the
 * idempotency and the retry schedule are proved by
 * `tests/integration/outbox.test.ts` against a handler that exists only in that
 * file; a domain handler in the same change would have been the thing everyone
 * read, and the machinery underneath it would have been taken on trust.
 *
 * What a handler here must be: one event mapped onto one call, holding no rule
 * of its own (ADR 0016); a consumer name that is stable forever, because
 * `outbox.deliveries` is keyed on it; and an explicit grant for anything it
 * touches. The default is nothing at all, which is the friction that makes each
 * one deliberate — every handler reaches its table through a single function
 * and no table grant, which is what that friction bought (ADR 0027).
 */
export const subscriptions: readonly OutboxSubscription[] = [
  staffReachSubscription,
  roomDirtySubscription,
  roomMovedSubscription,
  roomReturnedSubscription,
  folioLinePostedSubscription,
  depositEventRecordedSubscription,
  payrollRunApprovedSubscription,
  payrollRunReversedSubscription,
  directBookingSubscription,
  inventoryLowStockSubscription,
  ...webhookSubscriptions,
];

# 0075. Stock is the sum of an append-only ledger, written only by gated commands, in a platform module

Date: 2026-11-30

Status: Accepted — approved by Albaraa Zain on 2026-12-02 (local approver override)
Builds on [ADR 0009](0009-a-resident-reaches-their-own-stay-not-an-organization.md),
[ADR 0012](0012-a-write-is-bounded-by-a-policy-not-a-check.md),
[ADR 0013](0013-an-interface-is-shadcn-a-feature-folder-and-a-shared-kit.md) and
[ADR 0035](0035-all-inner-pages-have-a-back-button-with-proper-routing.md).
The rows are [`docs/features/inventory/edge-cases.csv`](../features/inventory/edge-cases.csv)
and the diagrams are beside them. Every row is `proposed`: it becomes `approved`
when the owner accepts this decision on the pull request.

## Context

Blueprint 5.7 lists Inventory as a Property-facing module and the Operator
Workspace already reserved its place in the rail, but nothing was behind it. A
store of towels, minibar stock and kitchen supplies is the kind of data that
goes wrong quietly: a quantity edited in place cannot be audited, two people
issuing the last of something at the same moment both succeed, and a figure kept
as a float drifts by a fraction nobody can find.

Two rules in the blueprint bear on the shape. Section 9.8 says a platform module
must be reusable by another host, so it may not say Property, Guest, Resident,
Stay, Reservation, AccommodationUnit or Folio. Section 3.5 says every write
passes the five gates, and ADR 0012 says a write is bounded by a policy, not by
a check the application remembers to make.

## Decision

**Stock is the sum of a ledger, and the ledger is append-only.** `inventory.movements`
holds one row per change of one item at one location. There is no column that
says how much is held; `inventory.stock_on_hand` is a view that sums the rows. A
trigger refuses update, delete and truncate for every role, the table owner
included, so a mistake cannot be edited away. A mistake is answered by a
reversal: a new movement of the opposite quantity that names the one it answers.
Whether a movement has been reversed is read from the reversal, never stored.

**Quantities are whole milli-units and money is whole minor units.** 10.5 kg is 10500. There is no float column in the schema and the workspace parses a typed
quantity by integer arithmetic (`apps/operator-workspace/src/lib/quantity.ts`, over
the same reading of a typed number that amounts use). An item's unit of
measure and currency cannot change once it has movements, because every
quantity and cost already written is in them.

**The database refuses negative stock, whoever writes.** A trigger on the ledger
takes an advisory transaction lock on the (item, location) pair, sums the
ledger, and refuses a row that would take it below zero. The lock is taken by
the trigger and not by the command, so a writer that skips the command is bound
too. Two people issuing the last of a quantity at once end with one movement and
one refusal, which the integration suite exercises with two connections and with
eight. A transfer takes its two locks in a fixed order so that opposite
transfers cannot deadlock.

**Every write is a `security definer` command that passes the five gates.**
`ranza_app` holds SELECT on the five tables and nothing else; the eleven
`app.inventory_*` commands are the only way in, each calls `inventory.gate(...)`
first, and each writes its audit record and outbox event in the same
transaction through helpers nobody else may execute. Permissions are three:
`inventory.view` reads, `inventory.manage` sets up and moves stock, and
`inventory.adjust` reverses a movement and posts a count, because correcting
history is a different act from recording it.

**Retries are safe.** Every command takes an idempotency key. The same key with
the same request returns the movement it made, writes no second audit record or
event, and a different request on a used key is refused. The key is locked in
the command so that two simultaneous retries do not both reach the unique index.

**A transfer is two legs written together or not at all**, joined by a deferred
self-reference, and reversing either leg reverses both.

**A count is a draft until posted.** Counting writes lines; posting writes one
`count_adjustment` for each line that differs from the ledger at the moment of
posting, and the lines are frozen. A count with nothing counted is not posted.

**Valuation is the weighted average of what came in.** `inventory.average_unit_cost`
divides the cost of receipts by their quantity; an issue is valued at that
average and does not change it. It is the simplest method that a reversal can
undo without re-pricing history.

**The module is host-agnostic and an adapter speaks Property.**
`packages/platform/inventory` takes a `scopeId`, an `organizationId` and a `deps`
object and says nothing of hospitality; `packages/adapters/ranza-inventory`
translates a Property to a scope and exposes the Ranza names. The workspace
screen reaches both only through `src/server/`, as every screen does.

## Not decided here

- **A count that is frozen at the moment counting starts** (INV-DEF-02). A count
  is measured against the ledger when it is posted, so a delivery received while
  people count is kept and an adjustment is the counted figure less what the
  ledger holds then. That is right for a store that keeps trading, and wrong for
  one that wants a physical-inventory cut-off. A snapshot of the ledger at the
  start is a table and a policy of its own. **The risk to accept:** a person who
  counts at ten and posts at four will adjust against four o'clock's ledger, and
  the audit record says so.
- **Other valuation methods** (INV-DEF-01): first-in-first-out and standard cost
  need cost layers.
- **Telling someone that stock is low** (INV-DEF-03). `inventory.low_stock_reached`
  is published once at the crossing; nothing consumes it until a worker for
  notifications does. The Stock tab shows low rows when read.
- **Purchasing, suppliers, recipes, lots and expiry** (INV-DEF-04, INV-DEF-05).

## Consequences

Stock is never wrong in a way that cannot be explained: every figure is a sum of
rows with a reason, an author and a time. The cost is that there is no
"fix this quantity" anywhere, only a reversal (which needs `inventory.adjust` and
a reason) or a count; people used to editing a spreadsheet will ask for the
edit, and the answer is the same each time.

Two kinds of test did not show red when their guard was removed, and the
sabotage record says so rather than hiding it. The unique indexes for
idempotency and for reversing once are subsumed in practice by the checks and
locks in the commands, so dropping an index alone fails nothing; they stay as
the backstop for a writer that skips the command. And a two-way race on the last
unit is timing-dependent under lock removal, which is why the eight-way and the
count-versus-issue races are the ones that carry the claim.

The pinned counts in `tests/database/insert_grants.test.sql` rose with the
eleven commands: security-definer functions from 141 to 152 and writers among
them from 54 to 62. Another lane that also adds definers will conflict on those
two numbers, and the resolution is to add both lanes' functions, not to pick a
side.

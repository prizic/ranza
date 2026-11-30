# @ranza/platform-tasks

Work one department asks of another, the conversation about it, and the note one
shift leaves the next. A reusable module: it coordinates work and never owns the
thing the work is on, so it cannot say what a task is _about_ (blueprint 5.17,
ADR 0074).

## What it holds

The `tasks` schema, written by `prisma/migrations/20260916019100_platform_tasks_and_handover`:

- `tasks.items`: a task has a title, a department (one of seven), a priority, a
  status, an optional due moment, an optional assignee, and optionally the
  `source_type` and `source_id` the host attached it to. A task is never
  deleted: one that is not wanted is cancelled with a reason.
- `tasks.comments`: the conversation on a task. Append-only by trigger, so even
  the owner role cannot rewrite what was said.
- `tasks.shift_handovers`: the note a shift leaves the next, with the ids of the
  tasks it carried. Written once; only an acknowledgement is ever added.

A place is an opaque `scopeId` inside the organization (or none, for the whole
of it), and a person is a user id. What those are is the host's to say.

## Contract

Every command takes the transaction the caller owns, so a change and its audit
record commit together or not at all. The transaction must have a request
context (`withOrganizationContext`): without one the policies see no acting user
and deny.

```ts
const { taskId } = await createTaskWithin(tx, {
  organizationId, // opaque tenancy scope
  scopeId, // a place inside it, or null for the whole organization
  actorId,
  departmentKey: "maintenance",
  title: "Replace the corridor light",
  priority: "high", // low | normal | high | urgent
  dueAt, // a moment, or omitted
  assigneeUserId, // must reach the place; the table refuses one who does not
});

await moveTaskWithin(tx, {
  actorId,
  taskId,
  from: "open", // optional; a task that has moved is refused, with where it is now
  to: "blocked",
  reason: "Waiting for the part", // required to block or cancel, checked first
});
```

| Reads                              | Writes                                              |
| ---------------------------------- | --------------------------------------------------- |
| `listTasksWithin`, `getTaskWithin` | `createTaskWithin`, `moveTaskWithin`                |
| `getTasksWithin` (by id)           | `updateTaskWithin`, `assignTaskWithin`              |
| `listCommentsWithin`               | `addCommentWithin`                                  |
| `listHandoversWithin`              | `createHandoverWithin`, `acknowledgeHandoverWithin` |
| `previewHandoverTasksWithin`       |                                                     |

`listTasksWithin` filters by department, status, priority, assignee and overdue
(due before now and not done or cancelled), orders the work still being done
first and then the most urgent and soonest due, and is bounded: 50 by default,
200 at most, and it says when there is more.

**What a handover carries.** When its author names no tasks it carries the
department's open, in-progress and blocked tasks that are high or urgent at that
place, most urgent first, at most a hundred. The rule is `selectHandoverTasks`,
and `previewHandoverTasksWithin` applies the same one, so the preview a screen
shows before the note is written and the note itself cannot disagree. Naming
`[]` carries none.

## What the database enforces

The module says each limit first so a caller gets a sentence naming the field,
but the tables are the authority.

- **Who wrote it is the database's to say.** Creator, completer, comment author
  and acknowledger are stamped by triggers from the acting user and appear in no
  insert or update grant.
- **A task moves only along the lines drawn.** `open` to anything active, `done`
  or `cancelled` only back to `open`; blocking and cancelling need a reason
  supplied in the same update; where a task belongs, its department, its
  creator and its source are never rewritten.
- **A handover is acknowledged once, by somebody other than its author.**
- **Reach and permission.** Three permissions (`tasks.view`, `tasks.manage`,
  `tasks.handover`) and reach to the place, in row-level security. A grant
  bounds columns; a policy bounds rows.

A refusal comes back as a typed error: `TaskInputError` before the database is
asked, then `TaskRefusedError`, `TaskMovedError` (carrying where the task is
now), `TaskTransitionError`, `AssigneeOutOfReachError`,
`HandoverAcknowledgedError`, `HandoverOwnNoteError`. Anything it does not
recognise is rethrown as the defect it is.

## Audit

Each write records `task.created`, `task.updated`, `task.assigned`,
`task.status_changed`, `task.commented`, `shift_handover.created` or
`shift_handover.acknowledged` through `@ranza/platform-audit`, in the same
transaction, with the place as the record's location. The context holds ids,
enum values and counts, never a title, a description, a reason or the words of
a comment or a handover.

## Not here

Notification of an assignment, a due-date reminder or an escalation: nothing is
subscribed to anything, and nothing here sends a message. Attachments on a
task belong to `@ranza/platform-files`. The screen is the Operator Workspace's,
and the translation of a Property and a Staff Member into a scope and a user id
is `packages/adapters/ranza-tasks`.

## What this module may not name

Nothing of the host's: it is a platform module, and
`scripts/dependency-boundaries.mjs` fails the build if Ranza vocabulary appears
in its source.

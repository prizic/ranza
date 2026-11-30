# @ranza/platform-tasks

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- The `tasks` schema: `tasks.items`, `tasks.comments` (append-only by trigger)
  and `tasks.shift_handovers`, with the `tasks.view`, `tasks.manage` and
  `tasks.handover` permissions and reach to the place
  (ADR 0074).
- `createTaskWithin`, `listTasksWithin` (filters for department, status,
  priority, assignee and overdue, bounded), `getTaskWithin`, `getTasksWithin`,
  `updateTaskWithin` and `assignTaskWithin`.
- `moveTaskWithin`: blocking and cancelling need a reason, checked before the
  database is asked; a task somebody moved first is refused with where it is now.
- `addCommentWithin` and `listCommentsWithin`.
- `createHandoverWithin`, `listHandoversWithin`, `previewHandoverTasksWithin` and
  `acknowledgeHandoverWithin`; a handover carries the department's active high
  and urgent tasks unless its author names others.
- An audit record for every write, in the caller's transaction, carrying ids,
  enum values and counts and none of a person's words.

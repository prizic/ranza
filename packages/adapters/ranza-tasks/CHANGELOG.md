# @ranza/adapter-tasks

Kept because a module is the unit of extraction: when this one is published or
ported, this file is what a new consumer reads first (blueprint 9.10).

Versions begin at the first publication, not before — see
[ADR 0011](../../../docs/adr/0011-module-anatomy-is-earned.md). Until then
everything lands under Unreleased.

## Unreleased

### Added

- `createTasksModule({ db })`: the board, a task's detail with its comments, the
  handover list with the tasks a new note would carry, and the commands to raise,
  move, change, assign and comment on a task and to write and acknowledge a
  handover, each in a request context.
- Due days read in the Property's time zone, and a shift date that defaults to
  the Property's business date.
- The viewer's task permissions on every read, so a screen offers only what the
  Staff Member can do.

# @ranza/adapter-tasks

Ranza's Property and Staff Members, put in front of the platform task module.
`@ranza/platform-tasks` knows a place as an opaque scope and a person as an id
and may not name a Property or a Guest; this is the side of the line where those
words live.

## What it does

`createTasksModule({ db })` returns the commands and reads the Tasks screen
needs. Each runs inside `withOrganizationContext` as the acting Staff Member, so
the policies on `tasks.*` are the whole of what bounds it.

| Read                                  | Command                              |
| ------------------------------------- | ------------------------------------ |
| `board(userId, propertyId, filter)`   | `create`, `move`, `update`, `assign` |
| `detail(userId, taskId)`              | `comment`                            |
| `handovers(userId, propertyId, dept)` | `createHandover`, `acknowledge`      |

- **A Property is the scope.** Every task raised here is at the Property it was
  raised for, and a Staff Member who does not reach it reads an empty board and
  is refused a write, the same answer a Property that does not exist gets.
- **What the viewer may do is read once.** The board and the handover list carry
  `mayView`, `mayManage` and `mayHandover` from the permissions the acting Staff
  Member holds, so the screen offers a button only to somebody who can press it.
  The database decides each press regardless.
- **Due days are the Property's.** A task is given a due _day_ and is overdue
  when that day has ended at the Property, in its own time zone and not the
  server's. A handover's shift date defaults to the Property's business date.
- **People are shown by address.** An account carries no display name (blueprint
  4.4), so an assignee, an author or an acknowledger is returned with an email
  for the screen to format. Assignees on offer are active Staff Members who reach
  the Property and whose role can work tasks.
- **A handover's preview and its note share one rule.** `handovers` returns the
  tasks a note written now would carry, from `selectHandoverTasks`, and marks
  each note `mayAcknowledge` only for somebody who may write handovers, is not
  its author, and finds it unacknowledged.

## What it does not do

Decide what a task is _for_. It adds no task source: nothing here raises a task
when a room is reported or a request is made, and `source_type` is not offered
by this adapter. It also sends no notification of an assignment.

## Errors

The platform module's typed errors are re-exported unchanged (`TaskInputError`,
`TaskRefusedError`, `TaskMovedError` and the rest), so the Workspace maps a
refusal to an outcome by name and rethrows anything else.

import { recordWithin } from "@ranza/platform-audit";
import {
  TaskInputError,
  TaskMovedError,
  TaskRefusedError,
  type MoveTask,
  type NewTask,
  type TaskChanges,
  type TaskPage,
  type TaskQuery,
  type TaskStatus,
  type TaskSummary,
} from "./contracts";
import {
  assertChanges,
  assertNewTask,
  assertUuid,
  boundedLimit,
  isDepartment,
  isPriority,
  isStatus,
  isUuid,
  reasonFor,
} from "./input";
import type { TasksClient } from "./ports";
import { refusal } from "./refusals";
import { TASK_COLUMNS, taskOf, type TaskRow } from "./rows";

/**
 * Raising, reading and working a task, for a caller that owns the transaction.
 *
 * Every write records what it did in the same transaction. The record carries
 * ids, enum values and counts, never a title, a description or a reason: those
 * are a person's words and the audit trail is read by more people than the task.
 */

/** Raises a task. It starts open, whatever the caller would like. */
export async function createTaskWithin(
  tx: TasksClient,
  task: NewTask,
): Promise<{ taskId: string }> {
  const valid = assertNewTask(task);

  let rows: { id: string }[];
  try {
    rows = await tx.$queryRawUnsafe<{ id: string }[]>(
      `insert into tasks.items
         (organization_id, scope_id, department_key, title, description,
          priority, due_at, assignee_user_id, source_type, source_id)
       values ($1::uuid, $2::uuid, $3, $4, $5, $6, $7::timestamptz, $8::uuid,
               $9, $10::uuid)
       returning id`,
      task.organizationId,
      task.scopeId,
      task.departmentKey,
      valid.title,
      valid.description,
      valid.priority,
      task.dueAt ?? null,
      task.assigneeUserId ?? null,
      valid.sourceType,
      task.sourceId ?? null,
    );
  } catch (error: unknown) {
    throw refusal(error);
  }
  const [created] = rows;
  if (!created) throw new TaskRefusedError();

  await recordWithin(tx, {
    organizationId: task.organizationId,
    locationId: task.scopeId,
    actorId: task.actorId,
    action: "task.created",
    subjectType: "task",
    subjectId: created.id,
    context: {
      departmentKey: task.departmentKey,
      priority: valid.priority,
      assigned: task.assigneeUserId != null,
      hasDueDate: task.dueAt != null,
    },
  });
  return { taskId: created.id };
}

/** One task, or null when there is none the actor reaches. */
export async function getTaskWithin(
  tx: TasksClient,
  taskId: string,
): Promise<TaskSummary | null> {
  if (!isUuid(taskId)) return null;
  const [row] = await tx.$queryRawUnsafe<TaskRow[]>(
    `select ${TASK_COLUMNS} from tasks.items as item where item.id = $1::uuid`,
    taskId,
  );
  return row ? taskOf(row) : null;
}

/** Tasks by id, in no particular order. Ids that are not reached are absent. */
export async function getTasksWithin(
  tx: TasksClient,
  taskIds: readonly string[],
): Promise<TaskSummary[]> {
  const ids = taskIds.filter(isUuid);
  if (ids.length === 0) return [];
  const rows = await tx.$queryRawUnsafe<TaskRow[]>(
    `select ${TASK_COLUMNS} from tasks.items as item
      where item.id = any ($1::uuid[])`,
    ids,
  );
  return rows.map(taskOf);
}

/**
 * Tasks, still-being-worked first, then the most urgent, then the soonest due.
 *
 * Absent statuses mean every status. A filter that is not a known value
 * narrows to nothing rather than raising, because it arrives from a URL
 * somebody can edit.
 */
export async function listTasksWithin(
  tx: TasksClient,
  query: TaskQuery,
): Promise<TaskPage> {
  assertUuid(query.organizationId, "organizationId");
  const limit = boundedLimit(query.limit);

  const unknown =
    (query.scopeId != null && !isUuid(query.scopeId)) ||
    (query.departmentKey !== undefined && !isDepartment(query.departmentKey)) ||
    (query.priority !== undefined && !isPriority(query.priority)) ||
    (query.assigneeUserId !== undefined && !isUuid(query.assigneeUserId)) ||
    (query.statuses !== undefined && !query.statuses.every(isStatus));
  if (unknown) return { tasks: [], hasMore: false };

  const rows = await tx.$queryRawUnsafe<TaskRow[]>(
    `select ${TASK_COLUMNS}
       from tasks.items as item
      where item.organization_id = $1::uuid
        and ($2::boolean is false or item.scope_id is not distinct from $3::uuid)
        and ($4::text is null or item.department_key = $4)
        and ($5::text[] is null or item.status = any ($5))
        and ($6::text is null or item.priority = $6)
        and ($7::uuid is null or item.assignee_user_id = $7::uuid)
        and ($8::boolean is false
             or (item.due_at < now() and item.status not in ('done', 'cancelled')))
      order by (item.status in ('done', 'cancelled')),
               case item.priority
                 when 'urgent' then 0 when 'high' then 1
                 when 'normal' then 2 else 3 end,
               item.due_at asc nulls last,
               item.created_at desc,
               item.id
      limit $9::int`,
    query.organizationId,
    query.scopeId !== undefined,
    query.scopeId ?? null,
    query.departmentKey ?? null,
    query.statuses === undefined ? null : [...query.statuses],
    query.priority ?? null,
    query.assigneeUserId ?? null,
    query.overdue === true,
    limit + 1,
  );

  return {
    tasks: rows.slice(0, limit).map(taskOf),
    hasMore: rows.length > limit,
  };
}

interface Moved {
  id: string;
  organization_id: string;
  scope_id: string | null;
  previous: TaskStatus;
}

/**
 * Moves a task along the lines the workflow draws, blocking and cancelling
 * only with a reason, which is checked before the database is asked.
 *
 * With `from` given, a task that is no longer there is refused as moved, with
 * where it is now, so a board read a minute ago cannot overwrite somebody's
 * newer move.
 */
export async function moveTaskWithin(
  tx: TasksClient,
  move: MoveTask,
): Promise<void> {
  assertUuid(move.taskId, "taskId");
  assertUuid(move.actorId, "actorId");
  if (!isStatus(move.to)) {
    throw new TaskInputError(`status ${move.to} is unknown`);
  }
  if (move.from !== undefined && !isStatus(move.from)) {
    throw new TaskInputError(`status ${move.from} is unknown`);
  }
  const reason = reasonFor(move.to, move.reason);

  let moved: Moved[];
  try {
    moved = await tx.$queryRawUnsafe<Moved[]>(
      `update tasks.items as item
          set status = $2, status_reason = $3
         from (select id, status as previous from tasks.items
                where id = $1::uuid) as before
        where item.id = before.id
          and item.status <> $2
          and ($4::text is null or item.status = $4)
        returning item.id, item.organization_id, item.scope_id, before.previous`,
      move.taskId,
      move.to,
      reason,
      move.from ?? null,
    );
  } catch (error: unknown) {
    throw refusal(error);
  }

  const [row] = moved;
  if (!row) throw await whyNotMoved(tx, move);

  await recordWithin(tx, {
    organizationId: row.organization_id,
    locationId: row.scope_id,
    actorId: move.actorId,
    action: "task.status_changed",
    subjectType: "task",
    subjectId: row.id,
    context: { from: row.previous, to: move.to, hasReason: reason !== null },
  });
}

/** Nothing was updated: the task moved first, or the actor may not move it. */
async function whyNotMoved(tx: TasksClient, move: MoveTask): Promise<Error> {
  const current = await getTaskWithin(tx, move.taskId);
  if (!current) return new TaskRefusedError();
  const movedOn = move.from !== undefined && current.status !== move.from;
  return current.status === move.to || movedOn
    ? new TaskMovedError(current.status)
    : new TaskRefusedError();
}

/**
 * Changes what a task says: its title, description, priority, due date or
 * assignee. Where it is, what department it is for and who raised it are never
 * rewritten (the database refuses them, and the columns are not granted).
 */
export async function updateTaskWithin(
  tx: TasksClient,
  update: { actorId: string; taskId: string; changes: TaskChanges },
): Promise<void> {
  assertUuid(update.actorId, "actorId");
  assertUuid(update.taskId, "taskId");
  const changes = assertChanges(update.changes);

  const sets = changes.map(
    (change, index) => `${change.column} = $${index + 2}::${change.cast}`,
  );
  let updated: {
    id: string;
    organization_id: string;
    scope_id: string | null;
  }[];
  try {
    updated = await tx.$queryRawUnsafe<typeof updated>(
      `update tasks.items
          set ${sets.join(", ")}
        where id = $1::uuid
        returning id, organization_id, scope_id`,
      update.taskId,
      ...changes.map((change) => change.value),
    );
  } catch (error: unknown) {
    throw refusal(error);
  }

  const [row] = updated;
  if (!row) throw new TaskRefusedError();

  const fields = changes
    .map((change) => change.column)
    .filter((column) => column !== "assignee_user_id");
  const assignee = changes.find(
    (change) => change.column === "assignee_user_id",
  );

  if (fields.length > 0) {
    await recordWithin(tx, {
      organizationId: row.organization_id,
      locationId: row.scope_id,
      actorId: update.actorId,
      action: "task.updated",
      subjectType: "task",
      subjectId: row.id,
      context: { fields },
    });
  }
  if (assignee) {
    await recordWithin(tx, {
      organizationId: row.organization_id,
      locationId: row.scope_id,
      actorId: update.actorId,
      action: "task.assigned",
      subjectType: "task",
      subjectId: row.id,
      context: { assigneeUserId: assignee.value },
    });
  }
}

/** Assigns a task, or unassigns it with null. */
export async function assignTaskWithin(
  tx: TasksClient,
  assignment: {
    actorId: string;
    taskId: string;
    assigneeUserId: string | null;
  },
): Promise<void> {
  await updateTaskWithin(tx, {
    actorId: assignment.actorId,
    taskId: assignment.taskId,
    changes: { assigneeUserId: assignment.assigneeUserId },
  });
}

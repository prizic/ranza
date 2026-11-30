import { recordWithin } from "@ranza/platform-audit";
import {
  ACTIVE_STATUSES,
  TaskRefusedError,
  type HandoverCandidateQuery,
  type HandoverQuery,
  type NewHandover,
  type ShiftHandover,
  type TaskSummary,
} from "./contracts";
import {
  assertNewHandover,
  assertUuid,
  boundedLimit,
  isDepartment,
  isUuid,
} from "./input";
import { selectHandoverTasks } from "./handover-selection";
import type { TasksClient } from "./ports";
import { refusal } from "./refusals";
import {
  HANDOVER_COLUMNS,
  TASK_COLUMNS,
  handoverOf,
  taskOf,
  type HandoverRow,
  type TaskRow,
} from "./rows";

/**
 * The note one shift leaves the next. Written once, never rewritten; the only
 * thing added to it afterwards is somebody else's acknowledgement.
 */

/** Active tasks looked at when choosing which a handover carries. */
const CANDIDATE_LIMIT = 500;

/**
 * The tasks a handover written now would carry when its author names none:
 * what the screen shows before the note is written, and what the note then
 * carries, from one rule.
 */
export async function previewHandoverTasksWithin(
  tx: TasksClient,
  query: HandoverCandidateQuery,
): Promise<TaskSummary[]> {
  assertUuid(query.organizationId, "organizationId");
  if (query.scopeId !== null && !isUuid(query.scopeId)) return [];
  if (!isDepartment(query.departmentKey)) return [];

  const rows = await tx.$queryRawUnsafe<TaskRow[]>(
    `select ${TASK_COLUMNS}
       from tasks.items as item
      where item.organization_id = $1::uuid
        and item.scope_id is not distinct from $2::uuid
        and item.department_key = $3
        and item.status = any ($4::text[])
      limit $5::int`,
    query.organizationId,
    query.scopeId,
    query.departmentKey,
    [...ACTIVE_STATUSES],
    CANDIDATE_LIMIT,
  );
  return selectHandoverTasks(rows.map(taskOf));
}

/** Writes the note. The author is the database's to say. */
export async function createHandoverWithin(
  tx: TasksClient,
  handover: NewHandover,
): Promise<{ handoverId: string; openTaskIds: string[] }> {
  const summary = assertNewHandover(handover);

  const openTaskIds =
    handover.openTaskIds === undefined
      ? (await previewHandoverTasksWithin(tx, handover)).map((task) => task.id)
      : [...handover.openTaskIds];

  let written: { id: string }[];
  try {
    written = await tx.$queryRawUnsafe<{ id: string }[]>(
      `insert into tasks.shift_handovers
         (organization_id, scope_id, department_key, shift_label, shift_date,
          summary, open_task_ids)
       values ($1::uuid, $2::uuid, $3, $4, $5::date, $6, $7::uuid[])
       returning id`,
      handover.organizationId,
      handover.scopeId,
      handover.departmentKey,
      handover.shiftLabel,
      handover.shiftDate,
      summary,
      openTaskIds,
    );
  } catch (error: unknown) {
    throw refusal(error);
  }
  const [created] = written;
  if (!created) throw new TaskRefusedError();

  await recordWithin(tx, {
    organizationId: handover.organizationId,
    locationId: handover.scopeId,
    actorId: handover.actorId,
    action: "shift_handover.created",
    subjectType: "shift_handover",
    subjectId: created.id,
    context: {
      departmentKey: handover.departmentKey,
      shiftLabel: handover.shiftLabel,
      openTaskCount: openTaskIds.length,
    },
  });
  return { handoverId: created.id, openTaskIds };
}

/** Recent notes, the latest shift first, and within a shift the latest written. */
export async function listHandoversWithin(
  tx: TasksClient,
  query: HandoverQuery,
): Promise<ShiftHandover[]> {
  assertUuid(query.organizationId, "organizationId");
  if (
    (query.scopeId != null && !isUuid(query.scopeId)) ||
    (query.departmentKey !== undefined && !isDepartment(query.departmentKey))
  ) {
    return [];
  }

  const rows = await tx.$queryRawUnsafe<HandoverRow[]>(
    `select ${HANDOVER_COLUMNS}
       from tasks.shift_handovers as handover
      where handover.organization_id = $1::uuid
        and ($2::boolean is false
             or handover.scope_id is not distinct from $3::uuid)
        and ($4::text is null or handover.department_key = $4)
      order by handover.shift_date desc, handover.created_at desc, handover.id
      limit $5::int`,
    query.organizationId,
    query.scopeId !== undefined,
    query.scopeId ?? null,
    query.departmentKey ?? null,
    boundedLimit(query.limit),
  );
  return rows.map(handoverOf);
}

/**
 * Acknowledges a note, once, as somebody other than its author. Both rules are
 * the database's: a second acknowledgement, or the author's own, is refused by
 * the table whoever asks.
 */
export async function acknowledgeHandoverWithin(
  tx: TasksClient,
  acknowledgement: { actorId: string; handoverId: string },
): Promise<void> {
  assertUuid(acknowledgement.actorId, "actorId");
  assertUuid(acknowledgement.handoverId, "handoverId");

  let acknowledged: {
    id: string;
    organization_id: string;
    scope_id: string | null;
    department_key: string;
  }[];
  try {
    acknowledged = await tx.$queryRawUnsafe<typeof acknowledged>(
      `update tasks.shift_handovers
          set acknowledged_by = $2::uuid, acknowledged_at = now()
        where id = $1::uuid
        returning id, organization_id, scope_id, department_key`,
      acknowledgement.handoverId,
      acknowledgement.actorId,
    );
  } catch (error: unknown) {
    throw refusal(error);
  }
  const [row] = acknowledged;
  if (!row) throw new TaskRefusedError();

  await recordWithin(tx, {
    organizationId: row.organization_id,
    locationId: row.scope_id,
    actorId: acknowledgement.actorId,
    action: "shift_handover.acknowledged",
    subjectType: "shift_handover",
    subjectId: row.id,
    context: { departmentKey: row.department_key },
  });
}

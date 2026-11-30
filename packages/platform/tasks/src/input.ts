import {
  DEFAULT_LIST_LIMIT,
  DEPARTMENTS,
  COMMENT,
  DESCRIPTION,
  HANDOVER_TASKS_MAX,
  MAX_LIST_LIMIT,
  PRIORITIES,
  REASON,
  SHIFT_LABELS,
  STATUSES,
  SUMMARY,
  TITLE,
  TaskInputError,
  type DepartmentKey,
  type NewHandover,
  type NewTask,
  type ShiftLabel,
  type TaskChanges,
  type TaskPriority,
  type TaskStatus,
} from "./contracts";

/**
 * The limits the tables enforce, said first so a caller gets a sentence naming
 * the field instead of a constraint violation. The tables stay the authority.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SOURCE_TYPE = /^[a-z][a-z0-9_]*$/;
const SHIFT_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

export function assertUuid(value: string, field: string): void {
  if (!UUID.test(value)) throw new TaskInputError(`${field} must be a uuid`);
}

export function isDepartment(value: string): value is DepartmentKey {
  return (DEPARTMENTS as readonly string[]).includes(value);
}

export function isPriority(value: string): value is TaskPriority {
  return (PRIORITIES as readonly string[]).includes(value);
}

export function isStatus(value: string): value is TaskStatus {
  return (STATUSES as readonly string[]).includes(value);
}

export function isShiftLabel(value: string): value is ShiftLabel {
  return (SHIFT_LABELS as readonly string[]).includes(value);
}

/** The limit a list asks for, kept between one and the cap. */
export function boundedLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_LIST_LIMIT;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_LIST_LIMIT);
}

function boundedText(
  value: string,
  field: string,
  limits: { min: number; max: number },
): string {
  const trimmed = value.trim();
  if (trimmed.length < limits.min || trimmed.length > limits.max) {
    throw new TaskInputError(
      `${field} is between ${limits.min} and ${limits.max} characters`,
    );
  }
  return trimmed;
}

function optionalText(
  value: string | null | undefined,
  field: string,
  max: number,
): string | null {
  const trimmed = value?.trim() ?? "";
  if (trimmed.length > max) {
    throw new TaskInputError(`${field} is at most ${max} characters`);
  }
  return trimmed === "" ? null : trimmed;
}

function assertDate(value: Date | null | undefined, field: string): void {
  if (value instanceof Date && Number.isNaN(value.getTime())) {
    throw new TaskInputError(`${field} is not a date`);
  }
}

export function validTitle(title: string): string {
  return boundedText(title, "a title", TITLE);
}

/** The reason a task is blocked or cancelled, trimmed and bounded. */
export function validReason(reason: string | null | undefined): string {
  return boundedText(reason ?? "", "a reason", REASON);
}

export function validCommentBody(body: string): string {
  return boundedText(body, "a comment", COMMENT);
}

export function validSummary(summary: string): string {
  return boundedText(summary, "a summary", SUMMARY);
}

export interface ValidTask {
  title: string;
  description: string | null;
  priority: TaskPriority;
  sourceType: string | null;
}

export function assertNewTask(task: NewTask): ValidTask {
  assertUuid(task.organizationId, "organizationId");
  assertUuid(task.actorId, "actorId");
  if (task.scopeId !== null) assertUuid(task.scopeId, "scopeId");
  if (!isDepartment(task.departmentKey)) {
    throw new TaskInputError(`department ${task.departmentKey} is unknown`);
  }
  const priority = task.priority ?? "normal";
  if (!isPriority(priority)) {
    throw new TaskInputError(`priority ${priority} is unknown`);
  }
  if (task.assigneeUserId) assertUuid(task.assigneeUserId, "assigneeUserId");
  assertDate(task.dueAt, "dueAt");

  const sourceType = task.sourceType ?? null;
  const sourceId = task.sourceId ?? null;
  if ((sourceType === null) !== (sourceId === null)) {
    throw new TaskInputError("sourceType and sourceId are given together");
  }
  if (sourceType !== null && !SOURCE_TYPE.test(sourceType)) {
    throw new TaskInputError(
      "sourceType is lower case letters, digits and underscores",
    );
  }
  if (sourceId !== null) assertUuid(sourceId, "sourceId");

  return {
    title: validTitle(task.title),
    description: optionalText(
      task.description,
      "a description",
      DESCRIPTION.max,
    ),
    priority,
    sourceType,
  };
}

/** The columns a change names and the values to write, in column order. */
export interface ColumnChange {
  column: "title" | "description" | "priority" | "due_at" | "assignee_user_id";
  /** The Postgres type the value is bound as. */
  cast: "text" | "timestamptz" | "uuid";
  value: unknown;
}

export function assertChanges(changes: TaskChanges): ColumnChange[] {
  const written: ColumnChange[] = [];
  if (changes.title !== undefined) {
    written.push({
      column: "title",
      cast: "text",
      value: validTitle(changes.title),
    });
  }
  if (changes.description !== undefined) {
    written.push({
      column: "description",
      cast: "text",
      value: optionalText(
        changes.description,
        "a description",
        DESCRIPTION.max,
      ),
    });
  }
  if (changes.priority !== undefined) {
    if (!isPriority(changes.priority)) {
      throw new TaskInputError(`priority ${changes.priority} is unknown`);
    }
    written.push({ column: "priority", cast: "text", value: changes.priority });
  }
  if (changes.dueAt !== undefined) {
    assertDate(changes.dueAt, "dueAt");
    written.push({
      column: "due_at",
      cast: "timestamptz",
      value: changes.dueAt,
    });
  }
  if (changes.assigneeUserId !== undefined) {
    if (changes.assigneeUserId !== null) {
      assertUuid(changes.assigneeUserId, "assigneeUserId");
    }
    written.push({
      column: "assignee_user_id",
      cast: "uuid",
      value: changes.assigneeUserId,
    });
  }
  if (written.length === 0) {
    throw new TaskInputError("a change names at least one field");
  }
  return written;
}

/**
 * What moving a task asks of its reason: blocking or cancelling needs one, and
 * moving anywhere else carries none. Said before the database, so the person
 * who forgot it is told which field.
 */
export function reasonFor(
  to: TaskStatus,
  reason: string | null | undefined,
): string | null {
  if (to === "blocked" || to === "cancelled") return validReason(reason);
  return null;
}

/** Whether a string is a real calendar date written `YYYY-MM-DD`. */
export function isCalendarDate(value: string): boolean {
  const match = SHIFT_DATE.exec(value);
  if (!match) return false;
  const [, year, month, day] = match;
  const parsed = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  );
  return (
    parsed.getUTCFullYear() === Number(year) &&
    parsed.getUTCMonth() === Number(month) - 1 &&
    parsed.getUTCDate() === Number(day)
  );
}

export function assertShiftDate(value: string): void {
  if (!SHIFT_DATE.test(value))
    throw new TaskInputError("shiftDate is YYYY-MM-DD");
  if (!isCalendarDate(value)) {
    throw new TaskInputError("shiftDate is not a calendar date");
  }
}

export function assertNewHandover(handover: NewHandover): string {
  assertUuid(handover.organizationId, "organizationId");
  assertUuid(handover.actorId, "actorId");
  if (handover.scopeId !== null) assertUuid(handover.scopeId, "scopeId");
  if (!isDepartment(handover.departmentKey)) {
    throw new TaskInputError(`department ${handover.departmentKey} is unknown`);
  }
  if (!isShiftLabel(handover.shiftLabel)) {
    throw new TaskInputError(`shift ${handover.shiftLabel} is unknown`);
  }
  assertShiftDate(handover.shiftDate);
  if (handover.openTaskIds !== undefined) {
    assertTaskIds(handover.openTaskIds);
  }
  return validSummary(handover.summary);
}

/** Named tasks: uuids, once each, and no more than a note may carry. */
export function assertTaskIds(ids: readonly string[]): void {
  if (ids.length > HANDOVER_TASKS_MAX) {
    throw new TaskInputError(
      `a handover carries at most ${HANDOVER_TASKS_MAX} tasks`,
    );
  }
  for (const id of ids) assertUuid(id, "an open task id");
  if (new Set(ids).size !== ids.length) {
    throw new TaskInputError("a handover names each task once");
  }
}

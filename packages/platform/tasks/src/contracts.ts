/**
 * What a task is, what a handover is, and what the module says when it refuses.
 *
 * Nothing here knows what a task is ABOUT: a place is an opaque `scopeId`, the
 * thing the work is on is a `sourceType` and `sourceId` the host chose, and a
 * department is one of seven work areas. A task coordinates work and never owns
 * the thing the work is on.
 */

export const DEPARTMENTS = [
  "front_office",
  "housekeeping",
  "maintenance",
  "food_and_beverage",
  "finance",
  "management",
  "general",
] as const;
export type DepartmentKey = (typeof DEPARTMENTS)[number];

export const PRIORITIES = ["low", "normal", "high", "urgent"] as const;
export type TaskPriority = (typeof PRIORITIES)[number];

export const STATUSES = [
  "open",
  "in_progress",
  "blocked",
  "done",
  "cancelled",
] as const;
export type TaskStatus = (typeof STATUSES)[number];

/** The permissions the tables ask for: read, work, and write a handover. */
export const TASKS_PERMISSIONS = {
  view: "tasks.view",
  manage: "tasks.manage",
  handover: "tasks.handover",
} as const;

/** The states a task is still being worked in. */
export const ACTIVE_STATUSES = ["open", "in_progress", "blocked"] as const;

export const SHIFT_LABELS = [
  "morning",
  "afternoon",
  "night",
  "general",
] as const;
export type ShiftLabel = (typeof SHIFT_LABELS)[number];

/** The limits the tables enforce, said here so a caller fails with a sentence. */
export const TITLE = { min: 3, max: 200 } as const;
export const DESCRIPTION = { max: 4000 } as const;
export const REASON = { min: 3, max: 500 } as const;
export const COMMENT = { min: 1, max: 4000 } as const;
export const SUMMARY = { min: 1, max: 4000 } as const;

/** A handover carries at most this many tasks (the table checks it too). */
export const HANDOVER_TASKS_MAX = 100;

export const DEFAULT_LIST_LIMIT = 50;
export const MAX_LIST_LIMIT = 200;

/** A refusal at the boundary, before the database is asked. */
export class TaskInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskInputError";
  }
}

/**
 * The database said no and did not say why: a policy (no permission, or the
 * task is somewhere the actor does not reach), a column grant, or a task that
 * does not exist. Those three are deliberately one answer.
 */
export class TaskRefusedError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("the task command was refused", options);
    this.name = "TaskRefusedError";
  }
}

/** Somebody moved the task first, or it is already where it was asked to go. */
export class TaskMovedError extends Error {
  constructor(readonly current: TaskStatus) {
    super(`the task is already ${current}`);
    this.name = "TaskMovedError";
  }
}

/** A move the lines of the workflow do not draw (done to blocked, say). */
export class TaskTransitionError extends Error {
  constructor(options?: { cause?: unknown }) {
    super("the task cannot move that way", options);
    this.name = "TaskTransitionError";
  }
}

/** The assignee does not reach where the task is. */
export class AssigneeOutOfReachError extends Error {
  constructor() {
    super("the assignee does not reach where this task is");
    this.name = "AssigneeOutOfReachError";
  }
}

/** A handover was acknowledged already; it is acknowledged once. */
export class HandoverAcknowledgedError extends Error {
  constructor() {
    super("the handover is already acknowledged");
    this.name = "HandoverAcknowledgedError";
  }
}

/** The author of a handover cannot acknowledge it. */
export class HandoverOwnNoteError extends Error {
  constructor() {
    super("a handover is acknowledged by somebody other than its author");
    this.name = "HandoverOwnNoteError";
  }
}

/** A task as a screen reads it. */
export interface TaskSummary {
  id: string;
  organizationId: string;
  scopeId: string | null;
  departmentKey: DepartmentKey;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  statusReason: string | null;
  dueAt: Date | null;
  assigneeUserId: string | null;
  createdBy: string;
  completedAt: Date | null;
  completedBy: string | null;
  sourceType: string | null;
  sourceId: string | null;
  /** Past due and still being worked: due before now, and not done or cancelled. */
  overdue: boolean;
  commentCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface TaskComment {
  id: string;
  taskId: string;
  authorUserId: string;
  body: string;
  createdAt: Date;
}

export interface ShiftHandover {
  id: string;
  organizationId: string;
  scopeId: string | null;
  departmentKey: DepartmentKey;
  shiftLabel: ShiftLabel;
  /** The calendar date of the shift, `YYYY-MM-DD`. */
  shiftDate: string;
  summary: string;
  openTaskIds: string[];
  authoredBy: string;
  acknowledgedBy: string | null;
  acknowledgedAt: Date | null;
  createdAt: Date;
}

export interface NewTask {
  organizationId: string;
  /** A place inside the organization, or null for the whole of it. */
  scopeId: string | null;
  actorId: string;
  departmentKey: DepartmentKey;
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  assigneeUserId?: string | null;
  /** What the task is about, named by the host. Both or neither. */
  sourceType?: string | null;
  sourceId?: string | null;
}

export interface TaskQuery {
  organizationId: string;
  scopeId?: string | null;
  departmentKey?: DepartmentKey;
  statuses?: readonly TaskStatus[];
  priority?: TaskPriority;
  assigneeUserId?: string;
  /** Due before now and not done or cancelled. */
  overdue?: boolean;
  /** At most 200. Defaults to 50. */
  limit?: number;
}

export interface TaskPage {
  tasks: TaskSummary[];
  /** There were more rows than the limit. */
  hasMore: boolean;
}

export interface MoveTask {
  actorId: string;
  taskId: string;
  to: TaskStatus;
  /** Where the caller saw the task. When given, a task that has moved is refused. */
  from?: TaskStatus;
  /** Required to block or cancel; nothing else carries one. */
  reason?: string | null;
}

export interface TaskChanges {
  title?: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  assigneeUserId?: string | null;
}

export interface NewComment {
  actorId: string;
  taskId: string;
  body: string;
}

export interface NewHandover {
  organizationId: string;
  scopeId: string | null;
  actorId: string;
  departmentKey: DepartmentKey;
  shiftLabel: ShiftLabel;
  shiftDate: string;
  summary: string;
  /**
   * The tasks the note carries. Omit it to carry every active high or urgent
   * task of the department at that place; give `[]` to carry none.
   */
  openTaskIds?: readonly string[];
}

export interface HandoverQuery {
  organizationId: string;
  scopeId?: string | null;
  departmentKey?: DepartmentKey;
  /** At most 200. Defaults to 50. */
  limit?: number;
}

export interface HandoverCandidateQuery {
  organizationId: string;
  scopeId: string | null;
  departmentKey: DepartmentKey;
}

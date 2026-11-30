import type {
  DepartmentKey,
  ShiftHandover,
  TaskPriority,
  TaskStatus,
  TaskSummary,
} from "@ranza/platform-tasks";

/**
 * What the Workspace reads and says about tasks. The platform module knows a
 * place as an opaque scope and a person as an id; this is where they become a
 * Property and a Staff Member with an address to show.
 */

/** A task, with the people on it named by their address. */
export interface TaskCard extends TaskSummary {
  /** The due day at the Property, `YYYY-MM-DD`, or null. */
  dueOn: string | null;
  assigneeEmail: string | null;
  createdByEmail: string | null;
  completedByEmail: string | null;
}

/** A Staff Member a task may be given to. */
export interface Assignee {
  userId: string;
  email: string;
}

export interface BoardFilter {
  departmentKey?: DepartmentKey;
  /** Absent means every status. */
  statuses?: readonly TaskStatus[];
  priority?: TaskPriority;
  assigneeUserId?: string;
  overdue?: boolean;
  limit?: number;
}

/** What the acting Staff Member may do with tasks at a Property. */
export interface TaskAccess {
  mayView: boolean;
  mayManage: boolean;
  mayHandover: boolean;
}

export interface TasksBoard extends TaskAccess {
  viewerId: string;
  /** The date at the Property now. */
  today: string;
  tasks: TaskCard[];
  hasMore: boolean;
  assignees: Assignee[];
}

export interface TaskComment {
  id: string;
  authorUserId: string;
  authorEmail: string | null;
  body: string;
  createdAt: Date;
}

export interface TaskDetail {
  task: TaskCard;
  comments: TaskComment[];
  viewerId: string;
}

/** A task a handover carried, as it reads now. */
export interface CarriedTask {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
}

export interface HandoverCard extends ShiftHandover {
  authorEmail: string | null;
  acknowledgedByEmail: string | null;
  tasks: CarriedTask[];
  /** The note names tasks the viewer may not read, or that no longer show. */
  hiddenTaskCount: number;
  /** Not the author's, not acknowledged, and the viewer may write handovers. */
  mayAcknowledge: boolean;
}

export interface HandoverBoard extends TaskAccess {
  viewerId: string;
  today: string;
  handovers: HandoverCard[];
  /** The tasks a note written now for the department would carry. */
  preview: TaskCard[];
  departmentKey: DepartmentKey;
}

export interface NewTaskInput {
  propertyId: string;
  departmentKey: string;
  title: string;
  description?: string | null;
  priority?: string;
  /** A day at the Property, `YYYY-MM-DD`. The task is due when that day ends. */
  dueOn?: string | null;
  assigneeUserId?: string | null;
}

export interface MoveTaskInput {
  taskId: string;
  from: string;
  to: string;
  reason?: string | null;
}

export interface TaskChangesInput {
  taskId: string;
  title?: string;
  description?: string | null;
  priority?: string;
  dueOn?: string | null;
  assigneeUserId?: string | null;
}

export interface NewHandoverInput {
  propertyId: string;
  departmentKey: string;
  shiftLabel: string;
  /** Defaults to today at the Property. */
  shiftDate?: string | null;
  summary: string;
  /** Omit to carry the department's active high and urgent tasks. */
  openTaskIds?: readonly string[];
}

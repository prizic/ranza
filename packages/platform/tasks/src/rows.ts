import type {
  DepartmentKey,
  ShiftHandover,
  ShiftLabel,
  TaskComment,
  TaskPriority,
  TaskStatus,
  TaskSummary,
} from "./contracts";

/** The columns every task read selects, and the shape they come back in. */
export const TASK_COLUMNS = `
  item.id, item.organization_id, item.scope_id, item.department_key,
  item.title, item.description, item.priority, item.status, item.status_reason,
  item.due_at, item.assignee_user_id, item.created_by, item.completed_at,
  item.completed_by, item.source_type, item.source_id,
  (item.due_at is not null
     and item.due_at < now()
     and item.status not in ('done', 'cancelled')) as overdue,
  (select count(*)::int from tasks.comments as comment
    where comment.task_id = item.id) as comment_count,
  item.created_at, item.updated_at`;

export interface TaskRow {
  id: string;
  organization_id: string;
  scope_id: string | null;
  department_key: DepartmentKey;
  title: string;
  description: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  status_reason: string | null;
  due_at: Date | null;
  assignee_user_id: string | null;
  created_by: string;
  completed_at: Date | null;
  completed_by: string | null;
  source_type: string | null;
  source_id: string | null;
  overdue: boolean;
  comment_count: number;
  created_at: Date;
  updated_at: Date;
}

export function taskOf(row: TaskRow): TaskSummary {
  return {
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    departmentKey: row.department_key,
    title: row.title,
    description: row.description,
    priority: row.priority,
    status: row.status,
    statusReason: row.status_reason,
    dueAt: row.due_at,
    assigneeUserId: row.assignee_user_id,
    createdBy: row.created_by,
    completedAt: row.completed_at,
    completedBy: row.completed_by,
    sourceType: row.source_type,
    sourceId: row.source_id,
    overdue: row.overdue,
    commentCount: row.comment_count,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export interface CommentRow {
  id: string;
  task_id: string;
  author_user_id: string;
  body: string;
  created_at: Date;
}

export function commentOf(row: CommentRow): TaskComment {
  return {
    id: row.id,
    taskId: row.task_id,
    authorUserId: row.author_user_id,
    body: row.body,
    createdAt: row.created_at,
  };
}

/** `shift_date` is read as text so a date never passes through a time zone. */
export const HANDOVER_COLUMNS = `
  handover.id, handover.organization_id, handover.scope_id,
  handover.department_key, handover.shift_label,
  handover.shift_date::text as shift_date, handover.summary,
  handover.open_task_ids, handover.authored_by, handover.acknowledged_by,
  handover.acknowledged_at, handover.created_at`;

export interface HandoverRow {
  id: string;
  organization_id: string;
  scope_id: string | null;
  department_key: DepartmentKey;
  shift_label: ShiftLabel;
  shift_date: string;
  summary: string;
  open_task_ids: string[];
  authored_by: string;
  acknowledged_by: string | null;
  acknowledged_at: Date | null;
  created_at: Date;
}

export function handoverOf(row: HandoverRow): ShiftHandover {
  return {
    id: row.id,
    organizationId: row.organization_id,
    scopeId: row.scope_id,
    departmentKey: row.department_key,
    shiftLabel: row.shift_label,
    shiftDate: row.shift_date,
    summary: row.summary,
    openTaskIds: row.open_task_ids,
    authoredBy: row.authored_by,
    acknowledgedBy: row.acknowledged_by,
    acknowledgedAt: row.acknowledged_at,
    createdAt: row.created_at,
  };
}

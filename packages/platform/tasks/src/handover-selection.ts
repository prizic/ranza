import {
  ACTIVE_STATUSES,
  HANDOVER_TASKS_MAX,
  type TaskPriority,
  type TaskStatus,
} from "./contracts";

/** What the selection needs to know about a task. */
export interface HandoverCandidate {
  id: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: Date | null;
  createdAt: Date;
}

const URGENCY: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  normal: 2,
  low: 3,
};

/**
 * Which tasks a handover carries when its author names none: those still being
 * worked (open, in progress or blocked) that are high or urgent, most urgent
 * first, the soonest due first among equals, and no more than a note may carry.
 *
 * The rule lives here and not in a query so that the preview a screen shows
 * before the note is written and the note itself cannot disagree.
 */
export function selectHandoverTasks<T extends HandoverCandidate>(
  candidates: readonly T[],
): T[] {
  return candidates
    .filter(
      (task) =>
        (ACTIVE_STATUSES as readonly TaskStatus[]).includes(task.status) &&
        (task.priority === "high" || task.priority === "urgent"),
    )
    .sort(
      (a, b) =>
        URGENCY[a.priority] - URGENCY[b.priority] ||
        (a.dueAt?.getTime() ?? Infinity) - (b.dueAt?.getTime() ?? Infinity) ||
        a.createdAt.getTime() - b.createdAt.getTime() ||
        a.id.localeCompare(b.id),
    )
    .slice(0, HANDOVER_TASKS_MAX);
}

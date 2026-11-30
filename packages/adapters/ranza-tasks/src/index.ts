export { createTasksModule } from "./module";
export type { TasksDeps, TasksModule } from "./module";
export type {
  Assignee,
  BoardFilter,
  CarriedTask,
  HandoverBoard,
  HandoverCard,
  MoveTaskInput,
  NewHandoverInput,
  NewTaskInput,
  TaskAccess,
  TaskCard,
  TaskChangesInput,
  TaskComment,
  TaskDetail,
  TasksBoard,
} from "./contracts";
export {
  ACTIVE_STATUSES,
  AssigneeOutOfReachError,
  COMMENT,
  DEPARTMENTS,
  DESCRIPTION,
  HandoverAcknowledgedError,
  HandoverOwnNoteError,
  PRIORITIES,
  REASON,
  SHIFT_LABELS,
  STATUSES,
  SUMMARY,
  TASKS_PERMISSIONS,
  TITLE,
  TaskInputError,
  TaskMovedError,
  TaskRefusedError,
  TaskTransitionError,
} from "@ranza/platform-tasks";
export type {
  DepartmentKey,
  ShiftLabel,
  TaskPriority,
  TaskStatus,
} from "@ranza/platform-tasks";

import type {
  BoardFilter,
  DepartmentKey,
  ShiftLabel,
  TaskPriority,
  TaskStatus,
} from "@ranza/adapter-tasks";

/**
 * What the Tasks screen offers, restated for the client.
 *
 * The adapter's own constants cannot be imported here: its module opens a
 * database client, and a client component must not carry that. The lists are
 * held to the adapter's by `tests/unit/tasks-screen.test.ts`, which is how
 * `features/staff/labels.ts` keeps the permission catalogue honest.
 */

export const DEPARTMENTS = [
  "front_office",
  "housekeeping",
  "maintenance",
  "food_and_beverage",
  "finance",
  "management",
  "general",
] as const satisfies readonly DepartmentKey[];

export const PRIORITIES = [
  "low",
  "normal",
  "high",
  "urgent",
] as const satisfies readonly TaskPriority[];

export const STATUSES = [
  "open",
  "in_progress",
  "blocked",
  "done",
  "cancelled",
] as const satisfies readonly TaskStatus[];

export const SHIFTS = [
  "morning",
  "afternoon",
  "night",
  "general",
] as const satisfies readonly ShiftLabel[];

/** Where a desk starts when nothing says otherwise. */
export const DEFAULT_DEPARTMENT: DepartmentKey = "front_office";

export type StatusFilter = "active" | "all" | TaskStatus;

export interface TaskFilters {
  department: DepartmentKey | "all";
  status: StatusFilter;
  priority: TaskPriority | "all";
  /** `me`, a Staff Member's id, or `all`. */
  assignee: string;
  overdue: boolean;
}

export const NO_FILTERS: TaskFilters = {
  department: "all",
  status: "active",
  priority: "all",
  assignee: "all",
  overdue: false,
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Search = Readonly<Record<string, string | string[] | undefined>>;

function one(search: Search, name: string): string | undefined {
  const value = search[name];
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(
  value: string | undefined,
  allowed: readonly T[],
): T | undefined {
  return allowed.find((candidate) => candidate === value);
}

/**
 * The filters a URL names. It is a string somebody can edit, so a value that
 * is not one the screen offers means "no filter" and never an error.
 */
export function filtersFrom(search: Search): TaskFilters {
  const assignee = one(search, "assignee");
  return {
    department: oneOf(one(search, "department"), DEPARTMENTS) ?? "all",
    status:
      oneOf(one(search, "status"), ["active", "all", ...STATUSES] as const) ??
      "active",
    priority: oneOf(one(search, "priority"), PRIORITIES) ?? "all",
    assignee:
      assignee === "me" || UUID.test(assignee ?? "")
        ? (assignee as string)
        : "all",
    overdue: one(search, "overdue") === "1",
  };
}

/** What the adapter is asked for, with `me` read as the viewer. */
export function boardFilterOf(
  filters: TaskFilters,
  viewerId: string,
): BoardFilter {
  const assignee = filters.assignee === "me" ? viewerId : filters.assignee;
  return {
    ...(filters.department === "all"
      ? {}
      : { departmentKey: filters.department }),
    ...(filters.status === "all"
      ? {}
      : {
          statuses:
            filters.status === "active"
              ? (["open", "in_progress", "blocked"] as const)
              : ([filters.status] as const),
        }),
    ...(filters.priority === "all" ? {} : { priority: filters.priority }),
    ...(assignee === "all" ? {} : { assigneeUserId: assignee }),
    ...(filters.overdue ? { overdue: true } : {}),
  };
}

export function hasFilters(filters: TaskFilters): boolean {
  return (
    filters.department !== "all" ||
    filters.status !== "active" ||
    filters.priority !== "all" ||
    filters.assignee !== "all" ||
    filters.overdue
  );
}

/** A task's own state change, as one press. */
export interface TaskAction {
  key: "start" | "resume" | "complete" | "block" | "cancel" | "reopen";
  to: TaskStatus;
  /** Blocking and cancelling say why, so the press opens a short question. */
  needsReason: boolean;
}

const START: TaskAction = {
  key: "start",
  to: "in_progress",
  needsReason: false,
};
const RESUME: TaskAction = {
  key: "resume",
  to: "in_progress",
  needsReason: false,
};
const COMPLETE: TaskAction = {
  key: "complete",
  to: "done",
  needsReason: false,
};
const BLOCK: TaskAction = { key: "block", to: "blocked", needsReason: true };
const CANCEL: TaskAction = {
  key: "cancel",
  to: "cancelled",
  needsReason: true,
};
const REOPEN: TaskAction = { key: "reopen", to: "open", needsReason: false };

/** The lines the workflow draws, as the buttons a task in each state offers. */
const ACTIONS: Record<TaskStatus, readonly TaskAction[]> = {
  open: [START, COMPLETE, BLOCK, CANCEL],
  in_progress: [COMPLETE, BLOCK, CANCEL],
  blocked: [RESUME, CANCEL],
  done: [REOPEN],
  cancelled: [REOPEN],
};

export function actionsFor(status: TaskStatus): readonly TaskAction[] {
  return ACTIONS[status];
}

/**
 * The shift somebody writing a note at this hour (0 to 23, at the Property) is
 * most likely ending: the night shift ends in the early morning, the morning
 * shift at two, the afternoon shift at ten.
 */
export function shiftAt(hour: number): ShiftLabel {
  if (hour < 6 || hour >= 22) return "night";
  if (hour < 14) return "morning";
  return "afternoon";
}

"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import type { TaskDetail, TaskStatus } from "@ranza/adapter-tasks";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * Working tasks and shift handovers from the Workspace (blueprint 5.17).
 *
 * Every command goes through the composition root under the acting user's
 * context (ADR 0007), and the policies and triggers decide whether it lands
 * (ADR 0012), so nothing here checks a permission. An outcome carries no
 * English: the component chooses the copy from `status` and `kind`.
 */

export type TasksOutcomeStatus =
  | "idle"
  | "done"
  | "invalid"
  | "refused"
  /** Somebody moved the task first, or it is already there; `current` says where. */
  | "moved"
  /** The workflow draws no line from here to there. */
  | "transition"
  /** The assignee does not reach the Property. */
  | "outOfReach"
  | "alreadyAcknowledged"
  /** The author tried to acknowledge their own note. */
  | "ownNote";

export interface TasksOutcome {
  status: TasksOutcomeStatus;
  /** What a successful command did, so the message can say so. */
  kind?: "created" | "saved" | "handover" | "acknowledged";
  current?: TaskStatus;
  taskId?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Matched by name as well, because a server bundle may hold two copies. */
function named(error: unknown, name: string): boolean {
  return error instanceof Error && error.name === name;
}

/**
 * What a refused command becomes. Unknown errors are rethrown: a failure this
 * does not recognise is a defect, not an outcome to show as a refusal.
 */
function outcomeOf(error: unknown): TasksOutcome {
  if (named(error, "TaskInputError")) return { status: "invalid" };
  if (named(error, "TaskRefusedError")) return { status: "refused" };
  if (named(error, "TaskMovedError")) {
    return {
      status: "moved",
      current: (error as Error & { current: TaskStatus }).current,
    };
  }
  if (named(error, "TaskTransitionError")) return { status: "transition" };
  if (named(error, "AssigneeOutOfReachError")) return { status: "outOfReach" };
  if (named(error, "HandoverAcknowledgedError")) {
    return { status: "alreadyAcknowledged" };
  }
  if (named(error, "HandoverOwnNoteError")) return { status: "ownNote" };
  throw error;
}

/**
 * Runs one command for the signed-in viewer, with the locale and the ids the
 * form must carry checked first. A malformed form is "invalid", never a cast
 * error surfacing as a crash.
 */
async function run(
  form: FormData,
  ids: readonly string[],
  command: (userId: string) => Promise<Partial<TasksOutcome>>,
): Promise<TasksOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { status: "refused" };

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return { status: "invalid" };
  if (!ids.every((id) => UUID.test(id))) return { status: "invalid" };

  try {
    const result = await command(viewer.userId);
    revalidatePath(`/${locale}/tasks`);
    return { status: "done", ...result };
  } catch (error: unknown) {
    const outcome = outcomeOf(error);
    // A refusal usually means the page is older than the truth: a permission
    // taken away, or a task moved. The next read shows what is true now.
    if (outcome.status !== "invalid") revalidatePath(`/${locale}/tasks`);
    return outcome;
  }
}

function text(form: FormData, field: string): string {
  return String(form.get(field) ?? "");
}

function optional(form: FormData, field: string): string | null {
  const value = text(form, field).trim();
  return value === "" ? null : value;
}

/** Raise a task at a Property. It starts open. */
export async function raiseTask(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const propertyId = text(form, "propertyId");
  const assigneeId = optional(form, "assigneeId");
  return run(
    form,
    [propertyId, ...(assigneeId ? [assigneeId] : [])],
    async (userId) => {
      const { taskId } = await getComposition().tasks.create(userId, {
        propertyId,
        departmentKey: text(form, "departmentKey"),
        title: text(form, "title"),
        description: optional(form, "description"),
        priority: text(form, "priority") || "normal",
        dueOn: optional(form, "dueOn"),
        assigneeUserId: assigneeId,
      });
      return { kind: "created", taskId };
    },
  );
}

/** Move a task between states; blocking and cancelling carry a reason. */
export async function moveTask(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const taskId = text(form, "taskId");
  return run(form, [taskId], async (userId) => {
    await getComposition().tasks.move(userId, {
      taskId,
      from: text(form, "from"),
      to: text(form, "to"),
      reason: optional(form, "reason"),
    });
    return { kind: "saved", taskId };
  });
}

/** Assign a task, or unassign it with an empty value. */
export async function assignTask(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const taskId = text(form, "taskId");
  const assigneeId = optional(form, "assigneeId");
  return run(
    form,
    [taskId, ...(assigneeId ? [assigneeId] : [])],
    async (userId) => {
      await getComposition().tasks.assign(userId, taskId, assigneeId);
      return { kind: "saved", taskId };
    },
  );
}

/** Add to the conversation on a task. */
export async function addComment(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const taskId = text(form, "taskId");
  return run(form, [taskId], async (userId) => {
    await getComposition().tasks.comment(userId, {
      taskId,
      body: text(form, "body"),
    });
    return { kind: "saved", taskId };
  });
}

/** Write the note a shift leaves the next, carrying the department's urgent work. */
export async function writeHandover(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const propertyId = text(form, "propertyId");
  return run(form, [propertyId], async (userId) => {
    await getComposition().tasks.createHandover(userId, {
      propertyId,
      departmentKey: text(form, "departmentKey"),
      shiftLabel: text(form, "shiftLabel"),
      shiftDate: optional(form, "shiftDate"),
      summary: text(form, "summary"),
    });
    return { kind: "handover" };
  });
}

/** Acknowledge another Staff Member's note, once. */
export async function acknowledgeHandover(
  _previous: TasksOutcome,
  form: FormData,
): Promise<TasksOutcome> {
  const handoverId = text(form, "handoverId");
  return run(form, [handoverId], async (userId) => {
    await getComposition().tasks.acknowledge(userId, handoverId);
    return { kind: "acknowledged" };
  });
}

/**
 * One task with its conversation, read when its sheet opens. Null when it is
 * not one the viewer reaches, which is what a deleted or foreign id looks like.
 */
export async function loadTask(taskId: string): Promise<TaskDetail | null> {
  const viewer = await currentViewer();
  if (!viewer || !UUID.test(taskId)) return null;
  return getComposition().tasks.detail(viewer.userId, taskId);
}

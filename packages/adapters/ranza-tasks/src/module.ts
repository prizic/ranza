import { withOrganizationContext, type PrismaClient } from "@ranza/db";
import {
  TaskInputError,
  acknowledgeHandoverWithin,
  addCommentWithin,
  assignTaskWithin,
  createHandoverWithin,
  createTaskWithin,
  getTaskWithin,
  getTasksWithin,
  isCalendarDate,
  isDepartment,
  isPriority,
  isShiftLabel,
  isStatus,
  listCommentsWithin,
  listHandoversWithin,
  listTasksWithin,
  moveTaskWithin,
  previewHandoverTasksWithin,
  updateTaskWithin,
  type DepartmentKey,
  type TaskChanges,
  type TasksClient,
  type TaskSummary,
} from "@ranza/platform-tasks";
import type {
  BoardFilter,
  HandoverBoard,
  HandoverCard,
  MoveTaskInput,
  NewHandoverInput,
  NewTaskInput,
  TaskCard,
  TaskChangesInput,
  TaskDetail,
  TasksBoard,
} from "./contracts";
import { assigneesAt, emailsOf } from "./people";
import {
  dueOnOf,
  endOfDay,
  propertyScope,
  requireScope,
  type PropertyScope,
} from "./scope";

export interface TasksDeps {
  /**
   * Client for tenant-owned tables. Must be `ranza_app`: not an owner, no
   * BYPASSRLS. The policies on the task tables are the whole of what bounds
   * every command here, and a privileged role is not subject to them.
   */
  db: PrismaClient;
}

const DEFAULT_DEPARTMENT: DepartmentKey = "front_office";

function department(value: string): DepartmentKey {
  if (!isDepartment(value)) {
    throw new TaskInputError(`department ${value} is unknown`);
  }
  return value;
}

/** A due day from a form: a calendar date, or nothing. */
function dueDay(value: string | null | undefined): string | null {
  const day = value?.trim() ?? "";
  if (day === "") return null;
  if (!isCalendarDate(day)) throw new TaskInputError("dueOn is YYYY-MM-DD");
  return day;
}

async function cardsOf(
  tx: TasksClient,
  tasks: readonly TaskSummary[],
  timeZone: string,
): Promise<TaskCard[]> {
  const emails = await emailsOf(
    tx,
    tasks.flatMap((task) => [
      task.assigneeUserId,
      task.createdBy,
      task.completedBy,
    ]),
  );
  return tasks.map((task) => ({
    ...task,
    dueOn: dueOnOf(task.dueAt, timeZone),
    assigneeEmail: task.assigneeUserId
      ? (emails.get(task.assigneeUserId) ?? null)
      : null,
    createdByEmail: emails.get(task.createdBy) ?? null,
    completedByEmail: task.completedBy
      ? (emails.get(task.completedBy) ?? null)
      : null,
  }));
}

/**
 * The Tasks screen: work one department asks of another at a Property, the
 * conversation on it, and the note one shift leaves the next (blueprint 5.17).
 *
 * Every statement runs in a request context and the policies on `tasks.*` are
 * the whole of what bounds it: nothing here asks whether the actor may do
 * something. The Property is the platform module's scope, and a Staff Member
 * is its user id; everything the platform module cannot name is said here.
 */
export function createTasksModule(deps: TasksDeps) {
  /** The Property a task is at, as the scope its due days are read in. */
  async function scopeOfTask(
    tx: TasksClient,
    taskId: string,
  ): Promise<PropertyScope> {
    const task = await getTaskWithin(tx, taskId);
    const scope = task?.scopeId ? await propertyScope(tx, task.scopeId) : null;
    if (!scope) throw new TaskInputError("no such task here");
    return scope;
  }

  async function board(
    userId: string,
    propertyId: string,
    filter: BoardFilter = {},
  ): Promise<TasksBoard> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const scope = await propertyScope(tx, propertyId);
      if (!scope || !(scope.mayView || scope.mayManage)) {
        return {
          viewerId: userId,
          today: scope?.today ?? new Date().toISOString().slice(0, 10),
          mayView: false,
          mayManage: false,
          mayHandover: false,
          tasks: [],
          hasMore: false,
          assignees: [],
        };
      }
      const page = await listTasksWithin(tx, {
        organizationId: scope.organizationId,
        scopeId: propertyId,
        ...filter,
      });
      return {
        viewerId: userId,
        today: scope.today,
        mayView: scope.mayView,
        mayManage: scope.mayManage,
        mayHandover: scope.mayHandover,
        tasks: await cardsOf(tx, page.tasks, scope.timeZone),
        hasMore: page.hasMore,
        assignees: scope.mayManage ? await assigneesAt(tx, propertyId) : [],
      };
    });
  }

  /** One task and what has been said on it, oldest first. */
  async function detail(
    userId: string,
    taskId: string,
  ): Promise<TaskDetail | null> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const task = await getTaskWithin(tx, taskId);
      if (!task) return null;
      const scope = task.scopeId ? await propertyScope(tx, task.scopeId) : null;
      const [card] = await cardsOf(tx, [task], scope?.timeZone ?? "UTC");
      const comments = await listCommentsWithin(tx, taskId);
      const emails = await emailsOf(
        tx,
        comments.map((comment) => comment.authorUserId),
      );
      return {
        viewerId: userId,
        task: card as TaskCard,
        comments: comments.map((comment) => ({
          id: comment.id,
          authorUserId: comment.authorUserId,
          authorEmail: emails.get(comment.authorUserId) ?? null,
          body: comment.body,
          createdAt: comment.createdAt,
        })),
      };
    });
  }

  async function create(
    userId: string,
    input: NewTaskInput,
  ): Promise<{ taskId: string }> {
    const departmentKey = department(input.departmentKey);
    const dueOn = dueDay(input.dueOn);
    const priority = input.priority ?? "normal";
    if (!isPriority(priority)) {
      throw new TaskInputError(`priority ${priority} is unknown`);
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const scope = await requireScope(tx, input.propertyId);
      return createTaskWithin(tx, {
        organizationId: scope.organizationId,
        scopeId: input.propertyId,
        actorId: userId,
        departmentKey,
        title: input.title,
        description: input.description ?? null,
        priority,
        dueAt: dueOn ? await endOfDay(tx, scope.timeZone, dueOn) : null,
        assigneeUserId: input.assigneeUserId ?? null,
      });
    });
  }

  async function move(userId: string, input: MoveTaskInput): Promise<void> {
    if (!isStatus(input.to)) {
      throw new TaskInputError(`status ${input.to} is unknown`);
    }
    if (!isStatus(input.from)) {
      throw new TaskInputError(`status ${input.from} is unknown`);
    }
    const { to, from } = input;
    await withOrganizationContext(deps.db, { userId }, (tx) =>
      moveTaskWithin(tx, {
        actorId: userId,
        taskId: input.taskId,
        from,
        to,
        reason: input.reason ?? null,
      }),
    );
  }

  async function update(
    userId: string,
    input: TaskChangesInput,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      const changes: TaskChanges = {};
      if (input.title !== undefined) changes.title = input.title;
      if (input.description !== undefined) {
        changes.description = input.description;
      }
      if (input.priority !== undefined) {
        if (!isPriority(input.priority)) {
          throw new TaskInputError(`priority ${input.priority} is unknown`);
        }
        changes.priority = input.priority;
      }
      if (input.assigneeUserId !== undefined) {
        changes.assigneeUserId = input.assigneeUserId;
      }
      if (input.dueOn !== undefined) {
        const dueOn = dueDay(input.dueOn);
        changes.dueAt = dueOn
          ? await endOfDay(
              tx,
              (await scopeOfTask(tx, input.taskId)).timeZone,
              dueOn,
            )
          : null;
      }
      await updateTaskWithin(tx, {
        actorId: userId,
        taskId: input.taskId,
        changes,
      });
    });
  }

  async function assign(
    userId: string,
    taskId: string,
    assigneeUserId: string | null,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, (tx) =>
      assignTaskWithin(tx, { actorId: userId, taskId, assigneeUserId }),
    );
  }

  async function comment(
    userId: string,
    input: { taskId: string; body: string },
  ): Promise<{ commentId: string }> {
    return withOrganizationContext(deps.db, { userId }, (tx) =>
      addCommentWithin(tx, { actorId: userId, ...input }),
    );
  }

  async function handovers(
    userId: string,
    propertyId: string,
    requested?: string,
  ): Promise<HandoverBoard> {
    const departmentKey =
      requested && isDepartment(requested) ? requested : DEFAULT_DEPARTMENT;
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const scope = await propertyScope(tx, propertyId);
      const mayRead = scope && (scope.mayView || scope.mayHandover);
      if (!scope || !mayRead) {
        return {
          viewerId: userId,
          today: scope?.today ?? new Date().toISOString().slice(0, 10),
          mayView: false,
          mayManage: false,
          mayHandover: false,
          handovers: [],
          preview: [],
          departmentKey,
        };
      }

      const notes = await listHandoversWithin(tx, {
        organizationId: scope.organizationId,
        scopeId: propertyId,
        limit: 30,
      });
      const carried = await getTasksWithin(
        tx,
        notes.flatMap((note) => note.openTaskIds),
      );
      const byId = new Map(carried.map((task) => [task.id, task]));
      const emails = await emailsOf(
        tx,
        notes.flatMap((note) => [note.authoredBy, note.acknowledgedBy]),
      );
      const preview =
        scope.mayHandover || scope.mayManage
          ? await previewHandoverTasksWithin(tx, {
              organizationId: scope.organizationId,
              scopeId: propertyId,
              departmentKey,
            })
          : [];

      const cards: HandoverCard[] = notes.map((note) => {
        const tasks = note.openTaskIds.flatMap((id) => {
          const task = byId.get(id);
          return task
            ? [
                {
                  id: task.id,
                  title: task.title,
                  priority: task.priority,
                  status: task.status,
                },
              ]
            : [];
        });
        return {
          ...note,
          authorEmail: emails.get(note.authoredBy) ?? null,
          acknowledgedByEmail: note.acknowledgedBy
            ? (emails.get(note.acknowledgedBy) ?? null)
            : null,
          tasks,
          hiddenTaskCount: note.openTaskIds.length - tasks.length,
          mayAcknowledge:
            scope.mayHandover &&
            note.acknowledgedBy === null &&
            note.authoredBy !== userId,
        };
      });

      return {
        viewerId: userId,
        today: scope.today,
        mayView: scope.mayView,
        mayManage: scope.mayManage,
        mayHandover: scope.mayHandover,
        handovers: cards,
        preview: await cardsOf(tx, preview, scope.timeZone),
        departmentKey,
      };
    });
  }

  async function createHandover(
    userId: string,
    input: NewHandoverInput,
  ): Promise<{ handoverId: string; openTaskCount: number }> {
    const departmentKey = department(input.departmentKey);
    if (!isShiftLabel(input.shiftLabel)) {
      throw new TaskInputError(`shift ${input.shiftLabel} is unknown`);
    }
    const { shiftLabel } = input;
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const scope = await requireScope(tx, input.propertyId);
      const written = await createHandoverWithin(tx, {
        organizationId: scope.organizationId,
        scopeId: input.propertyId,
        actorId: userId,
        departmentKey,
        shiftLabel,
        shiftDate: input.shiftDate?.trim() || scope.today,
        summary: input.summary,
        ...(input.openTaskIds ? { openTaskIds: input.openTaskIds } : {}),
      });
      return {
        handoverId: written.handoverId,
        openTaskCount: written.openTaskIds.length,
      };
    });
  }

  async function acknowledge(
    userId: string,
    handoverId: string,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, (tx) =>
      acknowledgeHandoverWithin(tx, { actorId: userId, handoverId }),
    );
  }

  return {
    board,
    detail,
    create,
    move,
    update,
    assign,
    comment,
    handovers,
    createHandover,
    acknowledge,
  };
}

export type TasksModule = ReturnType<typeof createTasksModule>;

import { describe, expect, it } from "vitest";
import {
  AssigneeOutOfReachError,
  HandoverAcknowledgedError,
  HandoverOwnNoteError,
  TaskInputError,
  TaskMovedError,
  TaskRefusedError,
  TaskTransitionError,
  acknowledgeHandoverWithin,
  addCommentWithin,
  createHandoverWithin,
  createTaskWithin,
  listTasksWithin,
  moveTaskWithin,
  selectHandoverTasks,
  updateTaskWithin,
  type HandoverCandidate,
  type TasksClient,
} from "../../packages/platform/tasks/src";

const ORG = "a1000000-0000-4000-8000-000000000001";
const SCOPE = "a2000000-0000-4000-8000-000000000001";
const ACTOR = "a3000000-0000-4000-8000-000000000001";
const TASK = "a4000000-0000-4000-8000-000000000001";
const TASK_2 = "a4000000-0000-4000-8000-000000000002";
const HANDOVER = "a5000000-0000-4000-8000-000000000001";

interface Calls {
  sql: string[];
  values: unknown[][];
  audited: { action: unknown; context: unknown }[];
}

/**
 * A transaction that answers each unsafe query from a queue and records the
 * audit writes, which arrive as tagged templates.
 */
function transaction(answers: (unknown[] | Error)[]) {
  const calls: Calls = { sql: [], values: [], audited: [] };
  const tx = {
    $executeRawUnsafe: async () => 0,
    $queryRawUnsafe: async (query: string, ...values: unknown[]) => {
      calls.sql.push(query);
      calls.values.push(values);
      const next = answers.shift() ?? [];
      if (next instanceof Error) throw next;
      return next;
    },
    $queryRaw: async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      calls.audited.push({ action: values[3], context: values[7] });
      return [
        {
          id: "a9000000-0000-4000-8000-000000000001",
          organizationId: ORG,
          locationId: null,
          actorId: ACTOR,
          action: values[3],
          subjectType: values[4],
          subjectId: values[5],
          reason: null,
          context: {},
          occurredAt: new Date(),
        },
      ];
    },
  } as unknown as TasksClient;
  return { tx, calls };
}

/** A database refusal as the driver adapter reports it. */
function refusedWith(code: string, message: string): Error {
  return Object.assign(new Error(message), {
    meta: { driverAdapterError: { cause: { code } } },
  });
}

const newTask = {
  organizationId: ORG,
  scopeId: SCOPE,
  actorId: ACTOR,
  departmentKey: "maintenance" as const,
  title: "Replace the corridor light",
};

describe("raising a task", () => {
  it("TK-S1-02: refuses a title that is too short before the database is asked", async () => {
    const { tx, calls } = transaction([]);
    await expect(
      createTaskWithin(tx, { ...newTask, title: "  ab " }),
    ).rejects.toBeInstanceOf(TaskInputError);
    expect(calls.sql).toHaveLength(0);
  });

  it("TK-S1-02: refuses a department the module does not know", async () => {
    const { tx } = transaction([]);
    await expect(
      createTaskWithin(tx, {
        ...newTask,
        departmentKey: "spa" as unknown as "general",
      }),
    ).rejects.toThrow("department spa is unknown");
  });

  it("TK-S1-03: refuses a source type given without its id", async () => {
    const { tx } = transaction([]);
    await expect(
      createTaskWithin(tx, { ...newTask, sourceType: "work_order" }),
    ).rejects.toThrow("given together");
  });

  it("TK-S1-37: writes the task trimmed, defaults the priority and audits it without words", async () => {
    const { tx, calls } = transaction([[{ id: TASK }]]);
    const created = await createTaskWithin(tx, {
      ...newTask,
      title: "  Replace the corridor light  ",
      description: "   ",
    });
    expect(created).toEqual({ taskId: TASK });
    expect(calls.values[0]).toContain("Replace the corridor light");
    expect(calls.values[0]).toContain("normal");
    expect(calls.values[0]).toContain(null);
    expect(calls.audited).toHaveLength(1);
    expect(calls.audited[0]?.action).toBe("task.created");
    const context = String(calls.audited[0]?.context);
    expect(context).not.toContain("corridor");
    expect(context).toContain('"priority":"normal"');
  });

  it("TK-S1-09: says the assignee does not reach where the task is, as its own error", async () => {
    const { tx } = transaction([
      refusedWith("23514", "the assignee does not reach where this task is"),
    ]);
    await expect(
      createTaskWithin(tx, { ...newTask, assigneeUserId: ACTOR }),
    ).rejects.toBeInstanceOf(AssigneeOutOfReachError);
  });

  it("TK-S1-05: reads a policy refusal as refused, and an unrecognised failure as itself", async () => {
    const policy = transaction([
      refusedWith("42501", "new row violates policy"),
    ]);
    await expect(createTaskWithin(policy.tx, newTask)).rejects.toBeInstanceOf(
      TaskRefusedError,
    );
    const broken = transaction([new Error("connection reset")]);
    await expect(createTaskWithin(broken.tx, newTask)).rejects.toThrow(
      "connection reset",
    );
  });
});

describe("moving a task", () => {
  it("TK-S1-13 and TK-S1-14: refuses blocking or cancelling without a reason, before the database", async () => {
    const { tx, calls } = transaction([]);
    for (const to of ["blocked", "cancelled"] as const) {
      await expect(
        moveTaskWithin(tx, { actorId: ACTOR, taskId: TASK, to }),
      ).rejects.toThrow("a reason is between 3 and 500 characters");
      await expect(
        moveTaskWithin(tx, { actorId: ACTOR, taskId: TASK, to, reason: " x " }),
      ).rejects.toBeInstanceOf(TaskInputError);
    }
    expect(calls.sql).toHaveLength(0);
  });

  it("TK-S1-12: carries no reason when moving anywhere else", async () => {
    const { tx, calls } = transaction([
      [{ id: TASK, organization_id: ORG, scope_id: SCOPE, previous: "open" }],
    ]);
    await moveTaskWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      to: "done",
      reason: "ignored",
    });
    expect(calls.values[0]?.[2]).toBeNull();
    expect(calls.audited[0]).toMatchObject({ action: "task.status_changed" });
  });

  it("TK-S1-37: audits the move with where it went from and to, and never the reason", async () => {
    const { tx, calls } = transaction([
      [{ id: TASK, organization_id: ORG, scope_id: SCOPE, previous: "open" }],
    ]);
    await moveTaskWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      to: "blocked",
      reason: "Waiting for the part",
    });
    const context = String(calls.audited[0]?.context);
    expect(context).toContain('"from":"open"');
    expect(context).toContain('"to":"blocked"');
    expect(context).not.toContain("part");
  });

  it("TK-S1-17: says where the task is now when somebody moved it first", async () => {
    const { tx } = transaction([
      [],
      [
        {
          id: TASK,
          organization_id: ORG,
          status: "done",
          priority: "normal",
          department_key: "general",
        },
      ],
    ]);
    const refused = await moveTaskWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      from: "open",
      to: "in_progress",
    }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(TaskMovedError);
    expect((refused as TaskMovedError).current).toBe("done");
  });

  it("TK-S1-06: is refused, not moved, when the task is not visible", async () => {
    const { tx } = transaction([[], []]);
    await expect(
      moveTaskWithin(tx, { actorId: ACTOR, taskId: TASK, to: "done" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-15: reads the trigger's refusal of a line the workflow does not draw", async () => {
    const { tx } = transaction([
      refusedWith("55000", "a task cannot go from done to blocked"),
    ]);
    await expect(
      moveTaskWithin(tx, {
        actorId: ACTOR,
        taskId: TASK,
        to: "blocked",
        reason: "no longer possible",
      }),
    ).rejects.toBeInstanceOf(TaskTransitionError);
  });
});

describe("changing a task", () => {
  it("TK-S1-11: refuses a change that names nothing", async () => {
    const { tx } = transaction([]);
    await expect(
      updateTaskWithin(tx, { actorId: ACTOR, taskId: TASK, changes: {} }),
    ).rejects.toThrow("at least one field");
  });

  it("TK-S1-37: audits an assignment on its own, naming only the assignee", async () => {
    const { tx, calls } = transaction([
      [{ id: TASK, organization_id: ORG, scope_id: SCOPE }],
    ]);
    await updateTaskWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      changes: { assigneeUserId: ACTOR },
    });
    expect(calls.audited.map((entry) => entry.action)).toEqual([
      "task.assigned",
    ]);
  });

  it("TK-S1-37: audits the fields changed by name and never what was written", async () => {
    const { tx, calls } = transaction([
      [{ id: TASK, organization_id: ORG, scope_id: SCOPE }],
    ]);
    await updateTaskWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      changes: { title: "A secret new title", priority: "high" },
    });
    const context = String(calls.audited[0]?.context);
    expect(context).toContain("title");
    expect(context).toContain("priority");
    expect(context).not.toContain("secret");
  });
});

describe("listing tasks", () => {
  it("TK-S1-20: bounds the limit and says when there is more", async () => {
    const row = (id: string) => ({
      id,
      organization_id: ORG,
      scope_id: SCOPE,
      department_key: "general",
      title: "A task",
      description: null,
      priority: "normal",
      status: "open",
      status_reason: null,
      due_at: null,
      assignee_user_id: null,
      created_by: ACTOR,
      completed_at: null,
      completed_by: null,
      source_type: null,
      source_id: null,
      overdue: false,
      comment_count: 0,
      created_at: new Date(),
      updated_at: new Date(),
    });
    const { tx, calls } = transaction([[row(TASK), row(TASK_2)]]);
    const page = await listTasksWithin(tx, {
      organizationId: ORG,
      limit: 1,
    });
    expect(page.tasks).toHaveLength(1);
    expect(page.hasMore).toBe(true);
    expect(calls.values[0]?.at(-1)).toBe(2);

    const huge = transaction([[]]);
    await listTasksWithin(huge.tx, { organizationId: ORG, limit: 9999 });
    expect(huge.calls.values[0]?.at(-1)).toBe(201);
    const none = transaction([[]]);
    await listTasksWithin(none.tx, { organizationId: ORG, limit: -5 });
    expect(none.calls.values[0]?.at(-1)).toBe(2);
  });

  it("TK-S1-22: narrows to nothing, without asking, for a filter that is not a known value", async () => {
    const { tx, calls } = transaction([]);
    const page = await listTasksWithin(tx, {
      organizationId: ORG,
      priority: "whenever" as unknown as "low",
    });
    expect(page).toEqual({ tasks: [], hasMore: false });
    expect(calls.sql).toHaveLength(0);
  });
});

describe("commenting", () => {
  it("TK-S1-27: refuses an empty comment before the database", async () => {
    const { tx, calls } = transaction([]);
    await expect(
      addCommentWithin(tx, { actorId: ACTOR, taskId: TASK, body: "   " }),
    ).rejects.toBeInstanceOf(TaskInputError);
    expect(calls.sql).toHaveLength(0);
  });

  it("TK-S1-28: is refused when the task is not one the actor reaches", async () => {
    const { tx } = transaction([[]]);
    await expect(
      addCommentWithin(tx, { actorId: ACTOR, taskId: TASK, body: "On it" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-37: audits that a comment was made and names no words of it", async () => {
    const { tx, calls } = transaction([
      [
        {
          id: "a8000000-0000-4000-8000-000000000001",
          organization_id: ORG,
          scope_id: SCOPE,
        },
      ],
    ]);
    await addCommentWithin(tx, {
      actorId: ACTOR,
      taskId: TASK,
      body: "The guest in 204 is angry",
    });
    expect(calls.audited[0]?.action).toBe("task.commented");
    expect(String(calls.audited[0]?.context)).not.toContain("angry");
  });
});

const candidate = (
  id: string,
  overrides: Partial<HandoverCandidate> = {},
): HandoverCandidate => ({
  id,
  status: "open",
  priority: "high",
  dueAt: null,
  createdAt: new Date("2026-01-01T00:00:00Z"),
  ...overrides,
});

describe("what a handover carries", () => {
  it("TK-S1-29: carries active high and urgent tasks and nothing else", () => {
    const picked = selectHandoverTasks([
      candidate("a", { priority: "low" }),
      candidate("b", { priority: "normal" }),
      candidate("c", { priority: "high", status: "blocked" }),
      candidate("d", { priority: "urgent", status: "in_progress" }),
      candidate("e", { priority: "urgent", status: "done" }),
      candidate("f", { priority: "high", status: "cancelled" }),
    ]);
    expect(picked.map((task) => task.id)).toEqual(["d", "c"]);
  });

  it("TK-S1-29: puts the most urgent first, then the soonest due, then the oldest", () => {
    const picked = selectHandoverTasks([
      candidate("late", { dueAt: new Date("2026-03-01") }),
      candidate("soon", { dueAt: new Date("2026-02-01") }),
      candidate("undated-old", { createdAt: new Date("2025-01-01") }),
      candidate("urgent", { priority: "urgent" }),
    ]);
    expect(picked.map((task) => task.id)).toEqual([
      "urgent",
      "soon",
      "late",
      "undated-old",
    ]);
  });

  it("TK-S1-29: carries at most a hundred, and nothing when there is nothing", () => {
    const many = Array.from({ length: 130 }, (_, index) =>
      candidate(String(index).padStart(3, "0")),
    );
    expect(selectHandoverTasks(many)).toHaveLength(100);
    expect(selectHandoverTasks([])).toEqual([]);
  });
});

describe("writing and acknowledging a handover", () => {
  const note = {
    organizationId: ORG,
    scopeId: SCOPE,
    actorId: ACTOR,
    departmentKey: "front_office" as const,
    shiftLabel: "night" as const,
    shiftDate: "2026-11-30",
    summary: "Quiet night. Room 12 key is at the desk.",
  };

  it("TK-S1-31: refuses a date that is not on the calendar", async () => {
    const { tx } = transaction([]);
    for (const shiftDate of ["2026-02-30", "30-11-2026", "2026-13-01"]) {
      await expect(
        createHandoverWithin(tx, { ...note, shiftDate }),
      ).rejects.toBeInstanceOf(TaskInputError);
    }
  });

  it("TK-S1-31: refuses a task named twice, a task that is not a uuid, and more than a hundred", async () => {
    const { tx } = transaction([]);
    await expect(
      createHandoverWithin(tx, { ...note, openTaskIds: [TASK, TASK] }),
    ).rejects.toThrow("once");
    await expect(
      createHandoverWithin(tx, { ...note, openTaskIds: ["nope"] }),
    ).rejects.toBeInstanceOf(TaskInputError);
    const hundredOne = Array.from(
      { length: 101 },
      (_, index) =>
        `a4000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
    );
    await expect(
      createHandoverWithin(tx, { ...note, openTaskIds: hundredOne }),
    ).rejects.toThrow("at most 100");
  });

  it("TK-S1-29: carries the tasks it was given, and none when given none", async () => {
    const { tx, calls } = transaction([[{ id: HANDOVER }]]);
    const written = await createHandoverWithin(tx, {
      ...note,
      openTaskIds: [],
    });
    expect(written).toEqual({ handoverId: HANDOVER, openTaskIds: [] });
    expect(calls.sql).toHaveLength(1);
    expect(calls.audited[0]?.action).toBe("shift_handover.created");
  });

  it("TK-S1-32 and TK-S1-33: reads the table's refusals of a second or an own acknowledgement as their own errors", async () => {
    const twice = transaction([
      refusedWith("55000", "a handover is acknowledged once"),
    ]);
    await expect(
      acknowledgeHandoverWithin(twice.tx, {
        actorId: ACTOR,
        handoverId: HANDOVER,
      }),
    ).rejects.toBeInstanceOf(HandoverAcknowledgedError);

    const own = transaction([
      refusedWith(
        "23514",
        "a handover is acknowledged by somebody other than its author",
      ),
    ]);
    await expect(
      acknowledgeHandoverWithin(own.tx, {
        actorId: ACTOR,
        handoverId: HANDOVER,
      }),
    ).rejects.toBeInstanceOf(HandoverOwnNoteError);
  });

  it("TK-S1-37: is refused when no handover is reached, and audits an acknowledgement", async () => {
    const none = transaction([[]]);
    await expect(
      acknowledgeHandoverWithin(none.tx, {
        actorId: ACTOR,
        handoverId: HANDOVER,
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);

    const ok = transaction([
      [
        {
          id: HANDOVER,
          organization_id: ORG,
          scope_id: SCOPE,
          department_key: "front_office",
        },
      ],
    ]);
    await acknowledgeHandoverWithin(ok.tx, {
      actorId: ACTOR,
      handoverId: HANDOVER,
    });
    expect(ok.calls.audited[0]?.action).toBe("shift_handover.acknowledged");
  });
});

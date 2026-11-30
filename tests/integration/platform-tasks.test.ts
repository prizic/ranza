/**
 * Tasks and shift handovers against a real database (blueprint 5.17, ADR 0074).
 *
 * The pgTAP suite proves each policy, trigger and grant one statement at a
 * time. This proves the paths they sit on: the module's commands and the
 * adapter's reads on ranza_app, as the host composes them, with the audit
 * record written in the same transaction.
 *
 * Every id is minted per run. `tasks.*` is append-only by trigger, so a run
 * cannot clean up after itself the way the older suites do, and a fixed id
 * would meet the last run's rows.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTasksModule } from "../../packages/adapters/ranza-tasks/src";
import {
  AssigneeOutOfReachError,
  HandoverAcknowledgedError,
  HandoverOwnNoteError,
  TaskInputError,
  TaskMovedError,
  TaskRefusedError,
  TaskTransitionError,
  addCommentWithin,
  createHandoverWithin,
  createTaskWithin,
  listCommentsWithin,
  moveTaskWithin,
} from "../../packages/platform/tasks/src";
import {
  createPrismaClient,
  withOrganizationContext,
} from "../../packages/db/src";

const ORG = randomUUID();
const OTHER_ORG = randomUUID();
const PROPERTY = randomUUID();
const ELSEWHERE_PROPERTY = randomUUID();
const OTHER_PROPERTY = randomUUID();

const MANAGER = randomUUID();
const DESK = randomUUID();
const HOUSEKEEPER = randomUUID();
const VIEWER = randomUUID();
const FINANCE = randomUUID();
const ELSEWHERE = randomUUID();
const OUTSIDER = randomUUID();
const ALL_USERS = [
  MANAGER,
  DESK,
  HOUSEKEEPER,
  VIEWER,
  FINANCE,
  ELSEWHERE,
  OUTSIDER,
];

const SHIPPED_SCOPE = "00000000-0000-0000-0000-000000000000";

const prisma = createPrismaClient(process.env.DATABASE_URL!);
const owner = createPrismaClient(process.env.DIRECT_URL!);
const tasks = createTasksModule({ db: prisma });

let runStarted: Date;

async function seed() {
  for (const [index, id] of ALL_USERS.entries()) {
    await owner.$executeRawUnsafe(
      `insert into public.users (id, email) values ($1, $2)
       on conflict (id) do nothing`,
      id,
      `tasks-int-${index}-${id.slice(0, 8)}@example.test`,
    );
  }
  for (const [id, name] of [
    [ORG, "Tasks Integration"],
    [OTHER_ORG, "Tasks Integration Elsewhere"],
  ]) {
    await owner.$executeRawUnsafe(
      `insert into public.organizations (id, name, status)
       values ($1, $2, 'active')`,
      id,
      name,
    );
    await owner.$executeRawUnsafe(
      `insert into public.subscriptions (organization_id, status)
       values ($1, 'active') on conflict (organization_id) do nothing`,
      id,
    );
  }
  await owner.$executeRawUnsafe(
    `insert into public.properties (id, organization_id, name, timezone) values
       ($1, $4, 'Tasks Property', 'Europe/Istanbul'),
       ($2, $4, 'Tasks Elsewhere Property', 'Europe/Istanbul'),
       ($3, $5, 'Tasks Other Organization', 'Europe/Istanbul')`,
    PROPERTY,
    ELSEWHERE_PROPERTY,
    OTHER_PROPERTY,
    ORG,
    OTHER_ORG,
  );
  // A role that reads tasks and works none of them.
  await owner.$executeRawUnsafe(
    `insert into public.staff_roles (scope_id, key, organization_id, name, permissions)
     values ($1, 'tasks_viewer', $1, 'Tasks viewer', array['tasks.view'])`,
    ORG,
  );
  await owner.$executeRawUnsafe(
    `insert into public.organization_memberships
       (organization_id, user_id, role, role_scope_id, access_scope) values
       ($1, $3, 'manager', $9, 'organization_wide'),
       ($1, $4, 'front_desk', $9, 'organization_wide'),
       ($1, $5, 'housekeeping', $9, 'assigned_properties'),
       ($1, $6, 'tasks_viewer', $1, 'organization_wide'),
       ($1, $7, 'finance', $9, 'organization_wide'),
       ($1, $8, 'manager', $9, 'assigned_properties'),
       ($2, $10, 'manager', $9, 'organization_wide')`,
    ORG,
    OTHER_ORG,
    MANAGER,
    DESK,
    HOUSEKEEPER,
    VIEWER,
    FINANCE,
    ELSEWHERE,
    SHIPPED_SCOPE,
    OUTSIDER,
  );
  await owner.$executeRawUnsafe(
    `insert into public.property_assignments (property_id, organization_id, user_id)
     values ($1, $3, $4), ($2, $3, $5)`,
    PROPERTY,
    ELSEWHERE_PROPERTY,
    ORG,
    HOUSEKEEPER,
    ELSEWHERE,
  );
}

async function audited(action: string, subjectId: string) {
  return owner.$queryRawUnsafe<
    { actor_id: string; location_id: string | null; context: unknown }[]
  >(
    `select actor_id, location_id, context from audit.records
      where action = $1 and subject_id = $2::uuid and occurred_at >= $3
      order by occurred_at desc, id desc`,
    action,
    subjectId,
    runStarted,
  );
}

/** Raises a task as the desk and returns its id. */
async function raise(
  title: string,
  extra: Partial<Parameters<typeof tasks.create>[1]> = {},
): Promise<string> {
  const { taskId } = await tasks.create(DESK, {
    propertyId: PROPERTY,
    departmentKey: "front_office",
    title,
    ...extra,
  });
  return taskId;
}

async function statusOf(taskId: string) {
  const detail = await tasks.detail(DESK, taskId);
  return detail?.task;
}

async function dayOffset(days: number): Promise<string> {
  const [row] = await owner.$queryRawUnsafe<{ day: string }[]>(
    `select to_char(app.property_today($1::uuid) + $2::int, 'YYYY-MM-DD') as day`,
    PROPERTY,
    days,
  );
  return row!.day;
}

beforeAll(async () => {
  runStarted = new Date(Date.now() - 1000);
  await seed();
}, 60_000);

afterAll(async () => {
  // tasks.* is append-only, so the rows stay; everything that makes them
  // reachable goes, which leaves them reachable by nobody.
  for (const statement of [
    `delete from public.property_assignments where organization_id in ('${ORG}', '${OTHER_ORG}')`,
    `delete from public.organization_memberships where organization_id in ('${ORG}', '${OTHER_ORG}')`,
    `delete from public.staff_roles where organization_id = '${ORG}'`,
    `delete from public.subscriptions where organization_id in ('${ORG}', '${OTHER_ORG}')`,
    `delete from public.properties where organization_id in ('${ORG}', '${OTHER_ORG}')`,
    `delete from public.organizations where id in ('${ORG}', '${OTHER_ORG}')`,
  ]) {
    await owner.$executeRawUnsafe(statement);
  }
  await prisma.$disconnect();
  await owner.$disconnect();
});

describe("raising and reading tasks", () => {
  it("TK-S1-01: a Staff Member raises a task, it starts open, names them, and is audited without its words", async () => {
    const taskId = await raise("Replace the lobby bulb", {
      description: "The one by the lift",
      priority: "high",
    });
    const task = await statusOf(taskId);
    expect(task).toMatchObject({
      status: "open",
      priority: "high",
      createdBy: DESK,
      scopeId: PROPERTY,
      organizationId: ORG,
      departmentKey: "front_office",
    });

    const [record] = await audited("task.created", taskId);
    expect(record).toMatchObject({ actor_id: DESK, location_id: PROPERTY });
    expect(JSON.stringify(record!.context)).not.toContain("bulb");
    expect(JSON.stringify(record!.context)).not.toContain("lift");
  });

  it("TK-S1-05: a role that may only read tasks sees them and can raise, move or comment on none", async () => {
    const taskId = await raise("Visible to the viewer");

    const board = await tasks.board(VIEWER, PROPERTY);
    expect(board).toMatchObject({
      mayView: true,
      mayManage: false,
      mayHandover: false,
    });
    expect(board.tasks.map((task) => task.id)).toContain(taskId);

    await expect(
      tasks.create(VIEWER, {
        propertyId: PROPERTY,
        departmentKey: "general",
        title: "Not allowed",
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
    await expect(
      tasks.move(VIEWER, { taskId, from: "open", to: "in_progress" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
    await expect(
      tasks.comment(VIEWER, { taskId, body: "Hello" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
    expect((await statusOf(taskId))?.status).toBe("open");
  });

  it("TK-S1-05: a role with no tasks permission gets an empty board and no buttons", async () => {
    const board = await tasks.board(FINANCE, PROPERTY);
    expect(board).toMatchObject({
      mayView: false,
      mayManage: false,
      mayHandover: false,
      tasks: [],
    });
  });

  it("TK-S1-06: a Staff Member who does not reach the Property sees nothing of it and cannot raise a task there", async () => {
    const taskId = await raise("Only for the Property's own staff");

    expect((await tasks.board(ELSEWHERE, PROPERTY)).tasks).toEqual([]);
    expect(await tasks.detail(ELSEWHERE, taskId)).toBeNull();
    await expect(
      tasks.create(ELSEWHERE, {
        propertyId: PROPERTY,
        departmentKey: "general",
        title: "Across the line",
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-07: another Organization's manager sees none of this Organization's tasks", async () => {
    const taskId = await raise("Private to the Organization");

    expect(await tasks.detail(OUTSIDER, taskId)).toBeNull();
    expect((await tasks.board(OUTSIDER, PROPERTY)).tasks).toEqual([]);
    await expect(
      tasks.move(OUTSIDER, { taskId, from: "open", to: "done" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-22: filters by department, status, priority, assignee and overdue", async () => {
    const marker = randomUUID().slice(0, 8);
    const kitchen = await raise(`Filter kitchen ${marker}`, {
      departmentKey: "food_and_beverage",
      priority: "low",
    });
    const mine = await raise(`Filter assigned ${marker}`, {
      departmentKey: "housekeeping",
      priority: "urgent",
      assigneeUserId: HOUSEKEEPER,
    });
    const started = await raise(`Filter started ${marker}`, {
      departmentKey: "housekeeping",
    });
    await tasks.move(DESK, {
      taskId: started,
      from: "open",
      to: "in_progress",
    });

    const ids = async (filter: Parameters<typeof tasks.board>[2]) =>
      (await tasks.board(DESK, PROPERTY, filter)).tasks
        .map((task) => task.id)
        .filter((id) => [kitchen, mine, started].includes(id));

    expect(await ids({ departmentKey: "food_and_beverage" })).toEqual([
      kitchen,
    ]);
    expect(new Set(await ids({ departmentKey: "housekeeping" }))).toEqual(
      new Set([mine, started]),
    );
    expect(await ids({ statuses: ["in_progress"] })).toEqual([started]);
    expect(await ids({ priority: "urgent" })).toEqual([mine]);
    expect(await ids({ assigneeUserId: HOUSEKEEPER })).toEqual([mine]);
    expect(await ids({ statuses: ["done"] })).toEqual([]);
  });

  it("TK-S1-21: a task is overdue when its due day has ended and it is still being worked", async () => {
    const yesterday = await dayOffset(-1);
    const today = await dayOffset(0);
    const late = await raise("Overdue by a day", { dueOn: yesterday });
    const due = await raise("Due today", { dueOn: today });
    const finished = await raise("Late but finished", { dueOn: yesterday });
    await tasks.move(DESK, { taskId: finished, from: "open", to: "done" });

    const lateTask = await statusOf(late);
    expect(lateTask).toMatchObject({ overdue: true, dueOn: yesterday });
    expect(await statusOf(due)).toMatchObject({ overdue: false, dueOn: today });
    expect((await statusOf(finished))?.overdue).toBe(false);

    const overdue = await tasks.board(DESK, PROPERTY, { overdue: true });
    const ids = overdue.tasks.map((task) => task.id);
    expect(ids).toContain(late);
    expect(ids).not.toContain(due);
    expect(ids).not.toContain(finished);
  });
});

describe("working a task", () => {
  it("TK-S1-09: assigns to somebody who reaches the Property, refuses somebody who does not, and unassigns", async () => {
    const taskId = await raise("Assign me");

    await tasks.assign(DESK, taskId, HOUSEKEEPER);
    expect((await statusOf(taskId))?.assigneeUserId).toBe(HOUSEKEEPER);
    const [assigned] = await audited("task.assigned", taskId);
    expect(assigned).toMatchObject({ actor_id: DESK });

    await expect(tasks.assign(DESK, taskId, ELSEWHERE)).rejects.toBeInstanceOf(
      AssigneeOutOfReachError,
    );
    expect((await statusOf(taskId))?.assigneeUserId).toBe(HOUSEKEEPER);

    await tasks.assign(DESK, taskId, null);
    expect((await statusOf(taskId))?.assigneeUserId).toBeNull();

    await expect(
      raise("Born assigned out of reach", { assigneeUserId: ELSEWHERE }),
    ).rejects.toBeInstanceOf(AssigneeOutOfReachError);
  });

  it("TK-S1-11: changes the title, priority and due day, and audits the fields and not the words", async () => {
    const taskId = await raise("Original wording");
    const day = await dayOffset(3);
    await tasks.update(DESK, {
      taskId,
      title: "Reworded entirely",
      priority: "urgent",
      dueOn: day,
    });
    expect(await statusOf(taskId)).toMatchObject({
      title: "Reworded entirely",
      priority: "urgent",
      dueOn: day,
    });
    await tasks.update(DESK, { taskId, dueOn: null });
    expect((await statusOf(taskId))?.dueAt).toBeNull();

    const records = JSON.stringify(await audited("task.updated", taskId));
    expect(records).toContain("title");
    expect(records).not.toContain("Reworded");
  });

  it("TK-S1-12: starting and completing stamp who completed it and when", async () => {
    const taskId = await raise("Start and finish");
    await tasks.move(HOUSEKEEPER, {
      taskId,
      from: "open",
      to: "in_progress",
    });
    await tasks.move(HOUSEKEEPER, {
      taskId,
      from: "in_progress",
      to: "done",
    });
    const task = await statusOf(taskId);
    expect(task).toMatchObject({ status: "done", completedBy: HOUSEKEEPER });
    expect(task?.completedAt).toBeInstanceOf(Date);

    const records = await audited("task.status_changed", taskId);
    expect(records).toHaveLength(2);
  });

  it("TK-S1-13: blocking needs a reason, which is kept and shown", async () => {
    const taskId = await raise("Wait for the part");
    await expect(
      tasks.move(DESK, { taskId, from: "open", to: "blocked" }),
    ).rejects.toBeInstanceOf(TaskInputError);
    await expect(
      tasks.move(DESK, { taskId, from: "open", to: "blocked", reason: "no" }),
    ).rejects.toBeInstanceOf(TaskInputError);
    expect((await statusOf(taskId))?.status).toBe("open");

    await tasks.move(DESK, {
      taskId,
      from: "open",
      to: "blocked",
      reason: "Supplier delivers on Thursday",
    });
    expect(await statusOf(taskId)).toMatchObject({
      status: "blocked",
      statusReason: "Supplier delivers on Thursday",
    });
    const [record] = await audited("task.status_changed", taskId);
    expect(JSON.stringify(record!.context)).not.toContain("Supplier");
  });

  it("TK-S1-14: cancelling needs a reason", async () => {
    const taskId = await raise("No longer wanted");
    await expect(
      tasks.move(DESK, { taskId, from: "open", to: "cancelled" }),
    ).rejects.toBeInstanceOf(TaskInputError);
    await tasks.move(DESK, {
      taskId,
      from: "open",
      to: "cancelled",
      reason: "The guest checked out",
    });
    expect(await statusOf(taskId)).toMatchObject({
      status: "cancelled",
      statusReason: "The guest checked out",
    });
  });

  it("TK-S1-15: a move the workflow does not draw is refused, and a task that is done cannot be blocked", async () => {
    const taskId = await raise("Already done");
    await tasks.move(DESK, { taskId, from: "open", to: "done" });
    await expect(
      tasks.move(DESK, {
        taskId,
        from: "done",
        to: "blocked",
        reason: "Cannot be",
      }),
    ).rejects.toBeInstanceOf(TaskTransitionError);
    expect((await statusOf(taskId))?.status).toBe("done");
  });

  it("TK-S1-16: reopening a done or cancelled task clears its completion and its reason", async () => {
    const done = await raise("Finished then reopened");
    await tasks.move(DESK, { taskId: done, from: "open", to: "done" });
    await tasks.move(DESK, { taskId: done, from: "done", to: "open" });
    expect(await statusOf(done)).toMatchObject({
      status: "open",
      completedAt: null,
      completedBy: null,
    });

    const cancelled = await raise("Cancelled then reopened");
    await tasks.move(DESK, {
      taskId: cancelled,
      from: "open",
      to: "cancelled",
      reason: "Changed our minds",
    });
    await tasks.move(DESK, {
      taskId: cancelled,
      from: "cancelled",
      to: "open",
    });
    expect(await statusOf(cancelled)).toMatchObject({
      status: "open",
      statusReason: null,
    });
  });

  it("TK-S1-17: a task somebody moved first is refused with where it is now, and nothing is overwritten", async () => {
    const taskId = await raise("Two people at once");
    await tasks.move(HOUSEKEEPER, { taskId, from: "open", to: "in_progress" });

    const refused = await tasks
      .move(DESK, { taskId, from: "open", to: "done" })
      .catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(TaskMovedError);
    expect((refused as TaskMovedError).current).toBe("in_progress");
    expect((await statusOf(taskId))?.status).toBe("in_progress");
  });

  it("TK-S1-24: housekeeping works tasks and comments on them, and writes no handover", async () => {
    const taskId = await raise("Housekeeping works this", {
      assigneeUserId: HOUSEKEEPER,
    });
    const board = await tasks.board(HOUSEKEEPER, PROPERTY);
    expect(board).toMatchObject({ mayManage: true, mayHandover: false });
    await tasks.move(HOUSEKEEPER, { taskId, from: "open", to: "in_progress" });
    await tasks.comment(HOUSEKEEPER, { taskId, body: "On my way" });

    await expect(
      tasks.createHandover(HOUSEKEEPER, {
        propertyId: PROPERTY,
        departmentKey: "housekeeping",
        shiftLabel: "morning",
        summary: "Not allowed",
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });
});

describe("comments", () => {
  it("TK-S1-25: a comment is stamped with whoever wrote it and read oldest first", async () => {
    const taskId = await raise("Talk about it");
    await tasks.comment(DESK, { taskId, body: "First" });
    await tasks.comment(HOUSEKEEPER, { taskId, body: "Second" });

    const detail = await tasks.detail(MANAGER, taskId);
    expect(detail?.comments.map((entry) => entry.body)).toEqual([
      "First",
      "Second",
    ]);
    expect(detail?.comments.map((entry) => entry.authorUserId)).toEqual([
      DESK,
      HOUSEKEEPER,
    ]);
    expect(detail?.task.commentCount).toBe(2);
    expect(detail?.comments[0]?.authorEmail).toContain("@example.test");
  });

  it("TK-S1-26: a comment cannot be edited or removed, by a request or by the owner", async () => {
    const taskId = await raise("Keep what was said");
    const { commentId } = await tasks.comment(DESK, { taskId, body: "Said" });

    await expect(
      withOrganizationContext(prisma, { userId: DESK }, (tx) =>
        tx.$executeRawUnsafe(
          "update tasks.comments set body = 'Unsaid' where id = $1::uuid",
          commentId,
        ),
      ),
    ).rejects.toThrow();
    await expect(
      owner.$executeRawUnsafe(
        "update tasks.comments set body = 'Unsaid' where id = $1::uuid",
        commentId,
      ),
    ).rejects.toThrow(/append-only/);
    await expect(
      owner.$executeRawUnsafe(
        "delete from tasks.comments where id = $1::uuid",
        commentId,
      ),
    ).rejects.toThrow(/append-only/);
    const comments = await withOrganizationContext(
      prisma,
      { userId: DESK },
      (tx) => listCommentsWithin(tx, taskId),
    );
    expect(comments.map((entry) => entry.body)).toEqual(["Said"]);
  });

  it("TK-S1-28: a comment on a task the Staff Member does not reach is refused", async () => {
    const taskId = await raise("Not for the other Property's staff");
    await expect(
      tasks.comment(ELSEWHERE, { taskId, body: "Intruding" }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
    await expect(
      withOrganizationContext(prisma, { userId: ELSEWHERE }, (tx) =>
        addCommentWithin(tx, { actorId: ELSEWHERE, taskId, body: "Again" }),
      ),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-37: a comment is audited by id and never by its words", async () => {
    const taskId = await raise("Audit the conversation");
    const { commentId } = await tasks.comment(DESK, {
      taskId,
      body: "The guest in 204 is angry",
    });
    const [record] = await audited("task.commented", taskId);
    expect(record).toMatchObject({ actor_id: DESK, location_id: PROPERTY });
    expect(JSON.stringify(record!.context)).toContain(commentId);
    expect(JSON.stringify(record!.context)).not.toContain("angry");
  });
});

describe("shift handovers", () => {
  /** A department of its own, so a run starts from nothing carried. */
  const department = "finance" as const;

  it("TK-S1-29: a handover carries the department's active high and urgent tasks and not the rest", async () => {
    const urgent = await raise("Urgent and open", {
      departmentKey: department,
      priority: "urgent",
    });
    const high = await raise("High and blocked", {
      departmentKey: department,
      priority: "high",
    });
    await tasks.move(DESK, {
      taskId: high,
      from: "open",
      to: "blocked",
      reason: "Waiting for the auditor",
    });
    const normal = await raise("Normal", { departmentKey: department });
    const finished = await raise("High but done", {
      departmentKey: department,
      priority: "high",
    });
    await tasks.move(DESK, { taskId: finished, from: "open", to: "done" });
    const otherDepartment = await raise("Urgent elsewhere", {
      departmentKey: "maintenance",
      priority: "urgent",
    });

    const before = await tasks.handovers(DESK, PROPERTY, department);
    expect(before.preview.map((task) => task.id).sort()).toEqual(
      [urgent, high].sort(),
    );

    const written = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: department,
      shiftLabel: "night",
      summary: "Two things still open for the morning",
    });
    expect(written.openTaskCount).toBe(2);

    const after = await tasks.handovers(MANAGER, PROPERTY, department);
    const note = after.handovers.find(
      (entry) => entry.id === written.handoverId,
    );
    expect(note?.tasks.map((task) => task.id).sort()).toEqual(
      [urgent, high].sort(),
    );
    expect(note?.tasks.map((task) => task.id)).not.toContain(normal);
    expect(note?.tasks.map((task) => task.id)).not.toContain(finished);
    expect(note?.tasks.map((task) => task.id)).not.toContain(otherDepartment);

    const none = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: department,
      shiftLabel: "morning",
      summary: "Nothing to carry on purpose",
      openTaskIds: [],
    });
    expect(none.openTaskCount).toBe(0);
  });

  it("TK-S1-30: a handover cannot name a task from another Organization or one that does not exist", async () => {
    const foreignTask = await withOrganizationContext(
      prisma,
      { userId: OUTSIDER },
      (tx) =>
        createTaskWithin(tx, {
          organizationId: OTHER_ORG,
          scopeId: OTHER_PROPERTY,
          actorId: OUTSIDER,
          departmentKey: "general",
          title: "Somebody else's task",
        }),
    );
    for (const taskId of [foreignTask.taskId, randomUUID()]) {
      await expect(
        tasks.createHandover(DESK, {
          propertyId: PROPERTY,
          departmentKey: "general",
          shiftLabel: "general",
          summary: "Naming what is not ours",
          openTaskIds: [taskId],
        }),
      ).rejects.toBeInstanceOf(TaskInputError);
    }
  });

  it("TK-S1-32: somebody other than the author acknowledges it once, and the note says who and when", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "front_office",
      shiftLabel: "afternoon",
      summary: "Room 12 key is at the desk",
      openTaskIds: [],
    });

    await tasks.acknowledge(MANAGER, handoverId);
    const note = (await tasks.handovers(MANAGER, PROPERTY)).handovers.find(
      (entry) => entry.id === handoverId,
    );
    expect(note).toMatchObject({
      authoredBy: DESK,
      acknowledgedBy: MANAGER,
      mayAcknowledge: false,
    });
    expect(note?.acknowledgedAt).toBeInstanceOf(Date);
    expect(note?.acknowledgedByEmail).toContain("@example.test");

    await expect(
      tasks.acknowledge(HOUSEKEEPER, handoverId),
    ).rejects.toBeInstanceOf(TaskRefusedError);
    await expect(tasks.acknowledge(DESK, handoverId)).rejects.toBeInstanceOf(
      HandoverAcknowledgedError,
    );
    const [record] = await audited("shift_handover.acknowledged", handoverId);
    expect(record).toMatchObject({ actor_id: MANAGER });
  });

  it("TK-S1-33: the author cannot acknowledge their own note, and is not offered the button", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "front_office",
      shiftLabel: "night",
      summary: "My own note",
      openTaskIds: [],
    });
    await expect(tasks.acknowledge(DESK, handoverId)).rejects.toBeInstanceOf(
      HandoverOwnNoteError,
    );
    const own = (await tasks.handovers(DESK, PROPERTY)).handovers.find(
      (entry) => entry.id === handoverId,
    );
    expect(own?.mayAcknowledge).toBe(false);
    const theirs = (await tasks.handovers(MANAGER, PROPERTY)).handovers.find(
      (entry) => entry.id === handoverId,
    );
    expect(theirs?.mayAcknowledge).toBe(true);
  });

  it("TK-S1-34: a role without the handover permission can read notes and neither write nor acknowledge one", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "front_office",
      shiftLabel: "morning",
      summary: "Readable by the viewer",
      openTaskIds: [],
    });
    const seen = await tasks.handovers(VIEWER, PROPERTY);
    const note = seen.handovers.find((entry) => entry.id === handoverId);
    expect(note?.mayAcknowledge).toBe(false);
    expect(seen.mayHandover).toBe(false);
    await expect(tasks.acknowledge(VIEWER, handoverId)).rejects.toBeInstanceOf(
      TaskRefusedError,
    );
    await expect(
      tasks.createHandover(VIEWER, {
        propertyId: PROPERTY,
        departmentKey: "front_office",
        shiftLabel: "morning",
        summary: "Not allowed",
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);
  });

  it("TK-S1-35: what a note said cannot be rewritten by a request", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "general",
      shiftLabel: "general",
      summary: "As written",
      openTaskIds: [],
    });
    await expect(
      withOrganizationContext(prisma, { userId: DESK }, (tx) =>
        tx.$executeRawUnsafe(
          "update tasks.shift_handovers set summary = 'Rewritten' where id = $1::uuid",
          handoverId,
        ),
      ),
    ).rejects.toThrow();
  });

  it("TK-S1-36: the latest shift comes first, and a Property with no notes reads as empty", async () => {
    const empty = await tasks.handovers(OUTSIDER, OTHER_PROPERTY);
    expect(empty.handovers).toEqual([]);

    const older = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "general",
      shiftLabel: "night",
      shiftDate: await dayOffset(-5),
      summary: "Older shift",
      openTaskIds: [],
    });
    const newer = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "general",
      shiftLabel: "night",
      shiftDate: await dayOffset(5),
      summary: "Newer shift",
      openTaskIds: [],
    });
    const order = (await tasks.handovers(DESK, PROPERTY)).handovers.map(
      (entry) => entry.id,
    );
    expect(order.indexOf(newer.handoverId)).toBeLessThan(
      order.indexOf(older.handoverId),
    );
  });

  it("TK-S1-36: the shift date defaults to today at the Property", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "general",
      shiftLabel: "morning",
      summary: "Dated by default",
      openTaskIds: [],
    });
    const note = (await tasks.handovers(DESK, PROPERTY)).handovers.find(
      (entry) => entry.id === handoverId,
    );
    expect(note?.shiftDate).toBe(await dayOffset(0));
  });

  it("TK-S1-37: a handover is audited with its counts and never its words", async () => {
    const { handoverId } = await tasks.createHandover(DESK, {
      propertyId: PROPERTY,
      departmentKey: "general",
      shiftLabel: "afternoon",
      summary: "Confidential remark about a guest",
      openTaskIds: [],
    });
    const [record] = await audited("shift_handover.created", handoverId);
    expect(record).toMatchObject({ actor_id: DESK, location_id: PROPERTY });
    expect(JSON.stringify(record!.context)).toContain("openTaskCount");
    expect(JSON.stringify(record!.context)).not.toContain("Confidential");
  });
});

describe("a failure is not a partial write", () => {
  it("TK-S1-37: a task and its audit record commit together or not at all", async () => {
    const marker = `Rolled back ${randomUUID().slice(0, 8)}`;
    await expect(
      withOrganizationContext(prisma, { userId: DESK }, async (tx) => {
        await createTaskWithin(tx, {
          organizationId: ORG,
          scopeId: PROPERTY,
          actorId: DESK,
          departmentKey: "general",
          title: marker,
        });
        await moveTaskWithin(tx, {
          actorId: DESK,
          taskId: randomUUID(),
          to: "done",
        });
      }),
    ).rejects.toBeInstanceOf(TaskRefusedError);

    const board = await tasks.board(DESK, PROPERTY, { limit: 200 });
    expect(board.tasks.map((task) => task.title)).not.toContain(marker);
  });
});

describe("a handover written through the module", () => {
  it("TK-S1-31: refuses a date that is not on the calendar before the database is asked", async () => {
    await expect(
      withOrganizationContext(prisma, { userId: DESK }, (tx) =>
        createHandoverWithin(tx, {
          organizationId: ORG,
          scopeId: PROPERTY,
          actorId: DESK,
          departmentKey: "general",
          shiftLabel: "general",
          shiftDate: "2026-02-30",
          summary: "Impossible day",
        }),
      ),
    ).rejects.toBeInstanceOf(TaskInputError);
  });
});

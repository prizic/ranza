import { recordWithin } from "@ranza/platform-audit";
import type { NewComment, TaskComment } from "./contracts";
import { MAX_LIST_LIMIT, TaskRefusedError } from "./contracts";
import { assertUuid, isUuid, validCommentBody } from "./input";
import type { TasksClient } from "./ports";
import { refusal } from "./refusals";
import { commentOf, type CommentRow } from "./rows";

/**
 * The conversation on a task. Append-only: a comment is never edited or
 * removed, so what the night shift said is what the morning shift reads.
 */

/**
 * Adds a comment to a task the actor reaches. The author is the database's to
 * say, from the acting user, so a request cannot put a colleague's name on one.
 */
export async function addCommentWithin(
  tx: TasksClient,
  comment: NewComment,
): Promise<{ commentId: string }> {
  assertUuid(comment.actorId, "actorId");
  assertUuid(comment.taskId, "taskId");
  const body = validCommentBody(comment.body);

  let written: {
    id: string;
    organization_id: string;
    scope_id: string | null;
  }[];
  try {
    written = await tx.$queryRawUnsafe<typeof written>(
      `with target as (
         select id, organization_id, scope_id
           from tasks.items
          where id = $1::uuid
       ), added as (
         insert into tasks.comments (organization_id, task_id, body)
         select organization_id, id, $2 from target
         returning id, organization_id
       )
       select added.id, added.organization_id, target.scope_id
         from added, target`,
      comment.taskId,
      body,
    );
  } catch (error: unknown) {
    throw refusal(error);
  }

  const [added] = written;
  if (!added) throw new TaskRefusedError();

  await recordWithin(tx, {
    organizationId: added.organization_id,
    locationId: added.scope_id,
    actorId: comment.actorId,
    action: "task.commented",
    subjectType: "task",
    subjectId: comment.taskId,
    context: { commentId: added.id },
  });
  return { commentId: added.id };
}

/** A task's comments, oldest first, so the thread reads in the order it was said. */
export async function listCommentsWithin(
  tx: TasksClient,
  taskId: string,
): Promise<TaskComment[]> {
  if (!isUuid(taskId)) return [];
  const rows = await tx.$queryRawUnsafe<CommentRow[]>(
    `select id, task_id, author_user_id, body, created_at
       from tasks.comments
      where task_id = $1::uuid
      order by created_at, id
      limit $2::int`,
    taskId,
    MAX_LIST_LIMIT,
  );
  return rows.map(commentOf);
}

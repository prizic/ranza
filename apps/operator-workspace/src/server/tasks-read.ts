import "server-only";
import {
  COMMENT,
  DESCRIPTION,
  REASON,
  SUMMARY,
  TITLE,
  type BoardFilter,
  type HandoverBoard,
  type TasksBoard,
} from "@ranza/adapter-tasks";
import { getComposition } from "./composition";
import { currentViewer } from "./viewer";

/**
 * What the Tasks screen reads, through the same funnel as every other screen:
 * the acting user is published before the query runs (ADR 0007). Not `cache`d,
 * because a command that changes a task and then reads must see its own change.
 */

const NOTHING = {
  mayView: false,
  mayManage: false,
  mayHandover: false,
} as const;

/** A Property's tasks, filtered and bounded, with what the viewer may do. */
export async function tasksBoard(
  propertyId: string,
  filter: BoardFilter,
): Promise<TasksBoard> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      ...NOTHING,
      viewerId: "",
      today: new Date().toISOString().slice(0, 10),
      tasks: [],
      hasMore: false,
      assignees: [],
    };
  }
  return getComposition().tasks.board(viewer.userId, propertyId, filter);
}

/** Recent handovers at a Property, and what a note written now would carry. */
export async function handoverBoard(
  propertyId: string,
  departmentKey: string,
): Promise<HandoverBoard> {
  const viewer = await currentViewer();
  if (!viewer) {
    return {
      ...NOTHING,
      viewerId: "",
      today: new Date().toISOString().slice(0, 10),
      handovers: [],
      preview: [],
      departmentKey: "front_office",
    };
  }
  return getComposition().tasks.handovers(
    viewer.userId,
    propertyId,
    departmentKey,
  );
}

/** The longest each free-text field may be, for the inputs that carry it. */
export const TASK_LIMITS = {
  title: TITLE.max,
  description: DESCRIPTION.max,
  reason: REASON.max,
  comment: COMMENT.max,
  summary: SUMMARY.max,
} as const;

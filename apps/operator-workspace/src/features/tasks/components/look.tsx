"use client";

import { useTranslations } from "next-intl";
import {
  ArrowDown,
  ArrowUp,
  Ban,
  CircleCheck,
  CircleDashed,
  CircleDot,
  CircleSlash,
  Flame,
  Minus,
  type LucideIcon,
} from "lucide-react";
import type { TaskPriority, TaskStatus } from "@ranza/adapter-tasks";
import { cn } from "@ranza/ui";

/**
 * How a status and a priority read: an icon and a word every time, never
 * colour alone (blueprint 18.5), and set as plain text in a line of facts, not
 * as a badge.
 */
const STATUS_ICON: Record<TaskStatus, LucideIcon> = {
  open: CircleDashed,
  in_progress: CircleDot,
  blocked: Ban,
  done: CircleCheck,
  cancelled: CircleSlash,
};

const PRIORITY_ICON: Record<TaskPriority, LucideIcon> = {
  low: ArrowDown,
  normal: Minus,
  high: ArrowUp,
  urgent: Flame,
};

export function StatusLabel({ status }: { status: TaskStatus }) {
  const t = useTranslations("tasks.statuses");
  const Icon = STATUS_ICON[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        status === "blocked" && "text-danger",
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {t(status)}
    </span>
  );
}

export function PriorityLabel({ priority }: { priority: TaskPriority }) {
  const t = useTranslations("tasks.priorities");
  const Icon = PRIORITY_ICON[priority];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5",
        priority === "urgent" && "font-medium text-danger",
      )}
    >
      <Icon aria-hidden="true" className="size-3.5" />
      {t(priority)}
    </span>
  );
}

"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import type {
  DepartmentKey,
  HandoverBoard,
  ShiftLabel,
  TasksBoard,
} from "@ranza/adapter-tasks";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Checkbox,
  Label,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ranza/ui";
import { staffName } from "../../../lib/staff-name";
import type { TasksOutcome } from "../../../server/tasks";
import {
  DEFAULT_DEPARTMENT,
  DEPARTMENTS,
  PRIORITIES,
  STATUSES,
  hasFilters,
  type TaskFilters,
} from "../model";
import { HandoverPanel } from "./handover-panel";
import { NewTaskDialog } from "./new-task-dialog";
import { OutcomeMessage } from "./outcome-message";
import { TaskList } from "./task-list";
import { TaskSheet } from "./task-sheet";

export interface TasksLimits {
  title: number;
  description: number;
  reason: number;
  comment: number;
  summary: number;
}

/**
 * Tasks (blueprint 5.17): the work one department asks of another, and the note
 * one shift leaves the next.
 *
 * What is listed is read on the server from the address, so the filters are
 * links a colleague can be sent and a reload keeps them; changing one is a
 * round trip, which is also how the list stays within its bound.
 */
export function TasksView({
  tab,
  board,
  handovers,
  filters,
  handoverDepartment,
  defaultShift,
  openTaskId,
  limits,
  locale,
  propertyId,
  propertyName,
  timeZone,
}: {
  tab: "tasks" | "handover";
  board: TasksBoard;
  handovers: HandoverBoard;
  filters: TaskFilters;
  handoverDepartment: DepartmentKey;
  defaultShift: ShiftLabel;
  openTaskId: string | null;
  limits: TasksLimits;
  locale: SupportedLocale;
  propertyId: string;
  propertyName: string;
  timeZone: string;
}) {
  const t = useTranslations("tasks");
  const f = useTranslations("tasks.filters");
  const departments = useTranslations("tasks.departments");
  const statuses = useTranslations("tasks.statuses");
  const priorities = useTranslations("tasks.priorities");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [, startTransition] = useTransition();
  const [creating, setCreating] = useState(false);
  const [raised, setRaised] = useState<TasksOutcome>({ status: "idle" });
  const [lastDepartment, setLastDepartment] = useState<DepartmentKey | null>(
    null,
  );
  const [selectedId, setSelectedId] = useState<string | null>(openTaskId);

  const setParam = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const search = next.toString();
      startTransition(() =>
        router.replace(search ? `${pathname}?${search}` : pathname, {
          scroll: false,
        }),
      );
    },
    [pathname, router, searchParams],
  );

  const onRaised = useCallback(
    (outcome: TasksOutcome, department: DepartmentKey) => {
      setRaised(outcome);
      setLastDepartment(department);
    },
    [],
  );

  const closeSheet = useCallback(() => {
    setSelectedId(null);
    if (searchParams.has("task")) setParam({ task: null });
  }, [searchParams, setParam]);

  // A desk raises several tasks for one department in a row, so the next one
  // starts where the last one ended; before any, where the list is looking.
  const initialDepartment: DepartmentKey =
    lastDepartment ??
    (filters.department === "all" ? DEFAULT_DEPARTMENT : filters.department);

  const newTask = useMemo(
    () =>
      board.mayManage ? (
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" className="size-4" />
          {t("newTask")}
        </Button>
      ) : null,
    [board.mayManage, t],
  );

  const assignee = filters.assignee;
  const assigneeLabel =
    assignee === "all"
      ? f("everyone")
      : assignee === "me"
        ? f("mine")
        : isolate(
            staffName(
              board.assignees.find((person) => person.userId === assignee)
                ?.email ?? null,
              t("formerStaff"),
            ),
          );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        aside={
          tab === "tasks" && (board.tasks.length > 0 || hasFilters(filters))
            ? newTask
            : null
        }
      >
        {/* h2: the page bar (AppPageBar) already sets this route's one h1. */}
        <h2 className="max-w-prose text-step-0 text-muted-foreground">
          {t("heading")}
        </h2>
      </PageHeader>

      <OutcomeMessage outcome={raised} />

      <Tabs
        onValueChange={(value) =>
          setParam({ tab: value === "tasks" ? null : value })
        }
        value={tab}
      >
        <TabsList className="max-w-full flex-wrap justify-start group-data-[orientation=horizontal]/tabs:h-auto">
          <TabsTrigger value="tasks">{t("tabs.tasks")}</TabsTrigger>
          <TabsTrigger value="handover">{t("tabs.handover")}</TabsTrigger>
        </TabsList>

        <TabsContent className="grid gap-4 pt-4" value="tasks">
          {board.mayManage ? null : (
            <p className="m-0 text-step--1 text-muted-foreground">
              {t("readOnly")}
            </p>
          )}

          <div className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="filter-department">{f("department")}</Label>
              <Select
                onValueChange={(value) =>
                  setParam({ department: value === "all" ? null : value })
                }
                value={filters.department}
              >
                <SelectTrigger className="w-48" id="filter-department">
                  <SelectValue>
                    {filters.department === "all"
                      ? f("allDepartments")
                      : departments(filters.department)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{f("allDepartments")}</SelectItem>
                  {DEPARTMENTS.map((key) => (
                    <SelectItem key={key} value={key}>
                      {departments(key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="filter-status">{f("status")}</Label>
              <Select
                onValueChange={(value) =>
                  setParam({ status: value === "active" ? null : value })
                }
                value={filters.status}
              >
                <SelectTrigger className="w-48" id="filter-status">
                  <SelectValue>
                    {filters.status === "active"
                      ? f("activeStatuses")
                      : filters.status === "all"
                        ? f("allStatuses")
                        : statuses(filters.status)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">{f("activeStatuses")}</SelectItem>
                  <SelectItem value="all">{f("allStatuses")}</SelectItem>
                  {STATUSES.map((key) => (
                    <SelectItem key={key} value={key}>
                      {statuses(key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="filter-priority">{f("priority")}</Label>
              <Select
                onValueChange={(value) =>
                  setParam({ priority: value === "all" ? null : value })
                }
                value={filters.priority}
              >
                <SelectTrigger className="w-40" id="filter-priority">
                  <SelectValue>
                    {filters.priority === "all"
                      ? f("allPriorities")
                      : priorities(filters.priority)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{f("allPriorities")}</SelectItem>
                  {PRIORITIES.map((key) => (
                    <SelectItem key={key} value={key}>
                      {priorities(key)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="filter-assignee">{f("assignee")}</Label>
              <Select
                onValueChange={(value) =>
                  setParam({ assignee: value === "all" ? null : value })
                }
                value={assignee}
              >
                <SelectTrigger className="w-48" id="filter-assignee">
                  <SelectValue>{assigneeLabel}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{f("everyone")}</SelectItem>
                  <SelectItem value="me">{f("mine")}</SelectItem>
                  {board.assignees
                    .filter((person) => person.userId !== board.viewerId)
                    .map((person) => (
                      <SelectItem key={person.userId} value={person.userId}>
                        {isolate(staffName(person.email, ""))}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex h-9 items-center gap-2">
              <Checkbox
                checked={filters.overdue}
                id="filter-overdue"
                onCheckedChange={(checked) =>
                  setParam({ overdue: checked ? "1" : null })
                }
              />
              <Label htmlFor="filter-overdue">{f("overdue")}</Label>
            </div>
            {hasFilters(filters) ? (
              <Button
                onClick={() =>
                  setParam({
                    department: null,
                    status: null,
                    priority: null,
                    assignee: null,
                    overdue: null,
                  })
                }
                size="sm"
                type="button"
                variant="ghost"
              >
                {f("clear")}
              </Button>
            ) : null}
          </div>

          <TaskList
            filtered={hasFilters(filters)}
            hasMore={board.hasMore}
            limits={{ reason: limits.reason }}
            locale={locale}
            mayManage={board.mayManage}
            newTask={newTask}
            onOpen={setSelectedId}
            propertyName={propertyName}
            tasks={board.tasks}
          />
        </TabsContent>

        <TabsContent className="pt-4" value="handover">
          <HandoverPanel
            board={handovers}
            defaultShift={defaultShift}
            department={handoverDepartment}
            limits={{ summary: limits.summary }}
            locale={locale}
            onDepartmentChange={(value) =>
              setParam({ handoverDepartment: value })
            }
            propertyId={propertyId}
            propertyName={propertyName}
            timeZone={timeZone}
          />
        </TabsContent>
      </Tabs>

      {creating ? (
        <NewTaskDialog
          assignees={board.assignees}
          initialDepartment={initialDepartment}
          limits={{ title: limits.title, description: limits.description }}
          locale={locale}
          onClose={() => setCreating(false)}
          onDone={onRaised}
          propertyId={propertyId}
          propertyName={propertyName}
          today={board.today}
          viewerId={board.viewerId}
        />
      ) : null}

      {selectedId ? (
        <TaskSheet
          assignees={board.assignees}
          limits={{ reason: limits.reason, comment: limits.comment }}
          locale={locale}
          mayManage={board.mayManage}
          onClose={closeSheet}
          taskId={selectedId}
          timeZone={timeZone}
        />
      ) : null}
    </div>
  );
}

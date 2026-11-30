import { notFound } from "next/navigation";
import { isSupportedLocale, localizeHref } from "@ranza/i18n";
import { setRequestLocale } from "next-intl/server";
import { gateOf } from "../../../../lib/screens";
import { ScreenDenied } from "../screen-denied";
import { TasksView } from "../../../../features/tasks/components/tasks-view";
import { hourAt } from "../../../../features/tasks/format";
import {
  boardFilterOf,
  filtersFrom,
  shiftAt,
} from "../../../../features/tasks/model";
import { frontDeskProperty } from "../../../../server/front-desk";
import {
  handoverBoard,
  TASK_LIMITS,
  tasksBoard,
} from "../../../../server/tasks-read";
import {
  requireViewer,
  screenProperties,
  whyDenied,
} from "../../../../server/viewer";

/**
 * Tasks (blueprint 5.17): the work one department asks of another, and the
 * shift handover. Platform Core, so no package selection removes it; what a
 * role sees is decided by `tasks.view`, `tasks.manage` and `tasks.handover`.
 *
 * Filters are read from the address and applied by the database query, so the
 * list stays bounded. `?task=<id>` opens a task's sheet, which is how a link
 * elsewhere names one.
 */
export default async function TasksPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  if (!isSupportedLocale(locale)) notFound();
  setRequestLocale(locale);
  const viewer = await requireViewer(locale);

  const query = await searchParams;
  const properties = await screenProperties(gateOf("tasks"));
  const property = await frontDeskProperty(
    properties,
    query as { property?: string },
    localizeHref(locale, "tasks"),
  );

  if (!property) {
    return (
      <ScreenDenied
        denial={await whyDenied(
          gateOf("tasks"),
          typeof query.property === "string" ? query.property : undefined,
        )}
        locale={locale}
      />
    );
  }

  const filters = filtersFrom(query);
  const requestedDepartment =
    typeof query.handoverDepartment === "string"
      ? query.handoverDepartment
      : undefined;
  const [board, handovers] = await Promise.all([
    tasksBoard(property.propertyId, boardFilterOf(filters, viewer.userId)),
    handoverBoard(property.propertyId, requestedDepartment ?? "front_office"),
  ]);

  const taskId = typeof query.task === "string" ? query.task : null;

  return (
    <TasksView
      board={board}
      defaultShift={shiftAt(hourAt(property.timezone))}
      filters={filters}
      handoverDepartment={handovers.departmentKey}
      handovers={handovers}
      limits={TASK_LIMITS}
      locale={locale}
      openTaskId={taskId}
      propertyId={property.propertyId}
      propertyName={property.propertyName}
      tab={query.tab === "handover" ? "handover" : "tasks"}
      timeZone={property.timezone}
    />
  );
}

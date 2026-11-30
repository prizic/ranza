import { TaskRefusedError, type TasksClient } from "@ranza/platform-tasks";
import type { TaskAccess } from "./contracts";

/** What a Property says about tasks at it, for the Staff Member acting. */
export interface PropertyScope extends TaskAccess {
  organizationId: string;
  timeZone: string;
  today: string;
}

/**
 * The Property as the task module's scope, with the permissions the acting
 * Staff Member holds in its Organization. Null when the Property is not one
 * they reach: the answer for a Property that does not exist is the same.
 */
export async function propertyScope(
  tx: TasksClient,
  propertyId: string,
): Promise<PropertyScope | null> {
  const [row] = await tx.$queryRaw<
    {
      organizationId: string;
      timeZone: string;
      today: string;
      mayView: boolean;
      mayManage: boolean;
      mayHandover: boolean;
    }[]
  >`
    select property.organization_id as "organizationId",
           property.timezone        as "timeZone",
           to_char(app.property_today(property.id), 'YYYY-MM-DD') as today,
           app.has_organization_permission(
             property.organization_id, 'tasks.view')     as "mayView",
           app.has_organization_permission(
             property.organization_id, 'tasks.manage')   as "mayManage",
           app.has_organization_permission(
             property.organization_id, 'tasks.handover') as "mayHandover"
      from public.properties as property
     where property.id = ${propertyId}::uuid
  `;
  return row ?? null;
}

export async function requireScope(
  tx: TasksClient,
  propertyId: string,
): Promise<PropertyScope> {
  const scope = await propertyScope(tx, propertyId);
  if (!scope) throw new TaskRefusedError();
  return scope;
}

/**
 * When a due day ends at the Property: midnight at the start of the next day
 * there. A task due on the 3rd is overdue from the 4th, in the Property's own
 * time and not the server's.
 */
export async function endOfDay(
  tx: TasksClient,
  timeZone: string,
  dueOn: string,
): Promise<Date> {
  const [row] = await tx.$queryRaw<{ dueAt: Date }[]>`
    select ((${dueOn}::date + 1)::timestamp at time zone ${timeZone}) as "dueAt"
  `;
  if (!row) throw new TaskRefusedError();
  return row.dueAt;
}

/** The day a due moment closes, at the Property: the inverse of `endOfDay`. */
export function dueOnOf(dueAt: Date | null, timeZone: string): string | null {
  if (dueAt === null) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(dueAt.getTime() - 60_000));
}

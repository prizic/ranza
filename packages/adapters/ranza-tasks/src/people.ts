import type { TasksClient } from "@ranza/platform-tasks";
import type { Assignee } from "./contracts";

/** Addresses by Staff Member id; an id that is not readable is absent. */
export async function emailsOf(
  tx: TasksClient,
  userIds: readonly (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(userIds.filter((id): id is string => id !== null))];
  if (ids.length === 0) return new Map();
  const rows = await tx.$queryRaw<{ id: string; email: string }[]>`
    select id, email from public.users where id = any (${ids}::uuid[])
  `;
  return new Map(rows.map((row) => [row.id, row.email]));
}

/**
 * Everybody a task at this Property may be given to: an active Staff Member
 * who reaches it and whose role can work tasks. Somebody who could not move
 * the task is not offered it, and the database refuses one who does not reach
 * the Property regardless.
 */
export async function assigneesAt(
  tx: TasksClient,
  propertyId: string,
): Promise<Assignee[]> {
  return tx.$queryRaw<Assignee[]>`
    select membership.user_id as "userId", account.email
      from public.properties as property
      join public.organization_memberships as membership
        on membership.organization_id = property.organization_id
      join public.users as account
        on account.id = membership.user_id
      join public.staff_roles as role
        on role.scope_id = membership.role_scope_id
       and role.key = membership.role
     where property.id = ${propertyId}::uuid
       and membership.status = 'active'
       and role.status = 'active'
       and 'tasks.manage' = any (role.permissions)
       and (membership.access_scope = 'organization_wide'
            or exists (
              select 1
                from public.property_assignments as assignment
               where assignment.user_id = membership.user_id
                 and assignment.property_id = property.id
                 and assignment.status = 'active'))
     order by account.email
  `;
}

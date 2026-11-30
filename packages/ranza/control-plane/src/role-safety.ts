import { assertUnprivileged, type PrismaClient } from "@ranza/db";

/**
 * Refuses a connection that is not the Control Plane's role as it was designed
 * (ADR 0070, mirroring the worker's check of ADR 0018).
 *
 * Two questions, both asked of the database because a URL cannot answer them.
 * The first is the one every host asks: is the role a superuser, does it carry
 * BYPASSRLS, does it own a table. The second is this role's own: does it hold
 * ANY privilege on ANY table, view or column. It must not — everything it does
 * is a SECURITY DEFINER function that asks which operator is acting — so a
 * grant added to it by hand, for convenience, turns a bounded credential into a
 * reader of the password hashes, and the Control Plane stops instead of serving.
 *
 * Objects an extension owns are left out: pgTAP and pg_stat_statements install
 * views that are public by design, and neither is something this role can use
 * to reach a credential.
 */
export async function assertControlPlaneRoleSafety(
  db: PrismaClient,
  label: string,
): Promise<void> {
  await assertUnprivileged(db, label);

  const reachable = await db.$queryRawUnsafe<{ relation: string }[]>(
    `select c.oid::regclass::text as relation
       from pg_class as c
       join pg_namespace as n on n.oid = c.relnamespace
      where n.nspname not in ('pg_catalog', 'information_schema')
        and n.nspname not like 'pg\\_%'
        and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and not exists (select 1 from pg_depend as d
                         where d.objid = c.oid and d.deptype = 'e')
        and (has_table_privilege(current_user, c.oid,
               'select, insert, update, delete, truncate, references, trigger')
             or has_any_column_privilege(current_user, c.oid,
               'select, insert, update, references'))
      order by 1
      limit 5`,
  );

  if (reachable.length > 0) {
    throw new Error(
      `${label} connects as a role that holds a privilege on ` +
        `${reachable.map((row) => row.relation).join(", ")}. The Control Plane ` +
        "role reaches the database only through control_plane.* functions, so a " +
        "table grant here is a way past every check those functions make.",
    );
  }
}

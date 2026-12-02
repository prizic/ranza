/**
 * Removing the history of Stays a suite is about to delete.
 *
 * A Stay keeps the history of its status changes (20260916015600), and that
 * history is append-only and names the Stay by a foreign key, so a suite whose
 * cleanup deletes its Stays fails on the first one that was ever checked out or
 * cancelled — and leaves everything else it made behind for the next run. The
 * table's guard is a trigger; replica mode is the one way a table owner
 * suspends triggers, and it is for fixtures and for nothing the product does.
 */
interface OwnerClient {
  $transaction<T>(statements: Promise<T>[]): Promise<T[]>;
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
}

export async function forgetStayHistory(
  owner: OwnerClient,
  organizationIds: readonly string[],
): Promise<void> {
  const list = organizationIds.map((id) => `'${id}'`).join(",");
  await owner.$transaction([
    owner.$executeRawUnsafe(`set local session_replication_role = replica`),
    owner.$executeRawUnsafe(
      `delete from public.stay_status_history where organization_id in (${list})`,
    ),
    // Deleting Stays and Folio lines without removing their outbox events leaves
    // orphaned `folio.line_posted` rows behind that fail and back off forever
    // when later outbox/ledger suites drain the shared queue.
    owner.$executeRawUnsafe(
      `delete from outbox.deliveries where event_id in (select id from outbox.events where organization_id in (${list}))`,
    ),
    owner.$executeRawUnsafe(
      `delete from outbox.events where organization_id in (${list})`,
    ),
  ]);
}

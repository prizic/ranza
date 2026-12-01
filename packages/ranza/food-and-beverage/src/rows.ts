/**
 * The row a command returned. A `select app.fnb_…()` always yields one; none
 * means the command did not run as written, which is a defect to report, not a
 * refusal to explain.
 */
export function present<T>(row: T | undefined): T {
  if (row === undefined) throw new Error("a command returned no row");
  return row;
}

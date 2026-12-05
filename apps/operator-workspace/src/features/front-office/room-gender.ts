/**
 * Whether a room refuses a Guest because of their gender (RB-DEF-01).
 *
 * The same test `app.room_admits()` makes when a booking or a Stay is saved: a
 * room that admits one gender takes only a Guest of that gender, and a Guest
 * with none recorded is not admitted to it (RB-S5-04). A room that admits
 * anyone refuses nobody. Read here only to mark a room in a picker before the
 * desk presses; the database still decides on saving.
 */
export function roomRefusesGuest(
  admits: "female" | "male" | null,
  guestGender: "female" | "male" | null,
): boolean {
  return admits !== null && admits !== guestGender;
}

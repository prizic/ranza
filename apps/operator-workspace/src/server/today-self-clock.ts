import "server-only";
import type { MyTimeClock } from "@ranza/hr";
import { getComposition } from "./composition";
import { holdsAt } from "./screen-links";
import { entitledProperties, HR_CAPABILITY } from "./viewer";

/**
 * The viewer's own clock for the Today page (HP-DEF-04), or null where Today
 * offers none.
 *
 * Human Resources is a screen that `hr.view` opens, and the time clock is a tab
 * of it, so a receptionist or a cleaner with no HR permission had nowhere to
 * clock in. Today is where they start the day, so it carries the clock for
 * anybody at a Property that has Human Resources and who cannot open that tab:
 * a person who holds `hr.view` already has the full clock one click away.
 *
 * Whether the viewer is an employee is not asked here. The employee directory
 * is read with `hr.view` and no read exists that does not take it, so the
 * clock finds the record linked to the login itself, when it is pressed
 * (`app.hr_clock_in`), and a login with none is refused there in words. This
 * read is advisory: a failure is recorded and answered as no card, so it never
 * holds Today up.
 */
export interface TodaySelfClock {
  mine: MyTimeClock;
  timeZone: string;
}

export async function todaySelfClock(
  property: { organizationId: string; propertyId: string },
  timeZone: string,
  userId: string,
): Promise<TodaySelfClock | null> {
  try {
    const [offered, hasHrScreen] = await Promise.all([
      entitledProperties(HR_CAPABILITY),
      holdsAt("hr.view", property.propertyId),
    ]);
    if (
      hasHrScreen ||
      !offered.some((other) => other.propertyId === property.propertyId)
    ) {
      return null;
    }
    const mine = await getComposition().hr.myTimeClock(
      userId,
      property.organizationId,
    );
    return { mine, timeZone };
  } catch (error: unknown) {
    console.error(
      "today.self_clock_failed",
      { propertyId: property.propertyId, userId },
      error,
    );
    return null;
  }
}

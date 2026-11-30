/**
 * Which Property the Workspace works in, and where switching to another one
 * lands (OA-S3-05, OA-S3-07). Shared by the server, which resolves the choice,
 * and the switcher, which makes it — so both read it the same way.
 */

/**
 * The Property last chosen on this device, for one person's session. A cookie
 * rather than a row: nothing needs to be migrated for a hint. It is only ever a
 * hint — every request checks it against what the viewer reaches, so a forged
 * or stale one falls back rather than widening anything — and signing in or out
 * clears it (`forgetsTheChoice`), so a shared terminal does not hand one
 * person's Property to the next (OA-S3-05, ADR 0019).
 */
export const PROPERTY_COOKIE = "ranza_property";

/** The Set-Cookie that clears {@link PROPERTY_COOKIE}. */
export const FORGET_PROPERTY = `${PROPERTY_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`;

/**
 * Whether an authentication request ends the last person's choice: every
 * sign-in, and sign-out. Clearing at sign-in covers a session that expired
 * without anybody signing out.
 */
export function forgetsTheChoice(pathname: string): boolean {
  return pathname.endsWith("/sign-out") || pathname.includes("/sign-in/");
}

const A_YEAR = 60 * 60 * 24 * 365;

/** Remembers `propertyId` on this device. Called by the switcher. */
export function rememberProperty(propertyId: string): void {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${PROPERTY_COOKIE}=${encodeURIComponent(propertyId)}; Path=/; SameSite=Lax; Max-Age=${A_YEAR}${secure}`;
}

/**
 * The Property to show from `properties`.
 *
 * `?property=` always wins: one it names is shown, and one it names that is
 * not in `properties` — switched off, out of reach, forged — shows nothing
 * rather than another Property, so the page and the switcher above it never
 * disagree about where the viewer is working (HK-S1-24). With none named, the
 * Property remembered on this device, when it is still in `properties`; then
 * the first. A remembered Property the viewer no longer reaches is passed over
 * silently.
 */
export function chooseProperty<T extends { propertyId: string }>(
  properties: readonly T[],
  requested: string | undefined,
  remembered: string | undefined,
): T | undefined {
  if (requested) {
    return properties.find((candidate) => candidate.propertyId === requested);
  }
  return (
    properties.find((candidate) => candidate.propertyId === remembered) ??
    properties[0]
  );
}

/**
 * The Property the shell names when the URL names none — which, once every
 * page that shows a Property has written its own into the URL, means a page
 * that shows none (Security, an unbuilt destination). What the switcher names
 * there and what the rail's links carry onward.
 *
 * Resolved against Today's Properties first, as Today resolves it, so the
 * links lead back to the day the viewer would land on; against every
 * switchable Property only for a viewer with Today nowhere.
 */
export function workingProperty<
  T extends { propertyId: string },
  U extends { propertyId: string },
>(
  todayProperties: readonly T[],
  switchable: readonly U[],
  remembered: string | undefined,
): T | U | undefined {
  return (
    chooseProperty(todayProperties, undefined, remembered) ??
    chooseProperty(switchable, undefined, remembered)
  );
}

/**
 * The Organization the shell names: that of the Property `?property=` names,
 * when it is one the viewer can switch to, and otherwise `fallback` — the
 * working Property's. A Staff Member of two Organizations who is working in
 * the second one's Property must not see the first one's name above it.
 */
export function organizationFor(
  requested: string | null | undefined,
  organizations: Readonly<Record<string, string>>,
  fallback: string | undefined,
): string | undefined {
  return (requested ? organizations[requested] : undefined) ?? fallback;
}

/** A Property the switcher offers, and the destinations open to the viewer there. */
export interface SwitchableProperty {
  propertyId: string;
  propertyName: string;
  organizationId: string;
  organizationName: string;
  /** Route segments, in rail order. */
  segments: readonly string[];
}

/**
 * Every Property the viewer can use at least one Workspace destination in —
 * the union across entitled capabilities and permission-gated screens — each
 * with the destinations open there, ordered as the rail orders them.
 * Deduplicated by Property; ordered by Organization, then Property. The
 * Organization's id breaks a tie between two with the same name, so each stays
 * in one run and the switcher can section them (OA-DIFF-04).
 */
export function switchableProperties(
  destinations: readonly {
    segment: string;
    properties: readonly {
      propertyId: string;
      propertyName: string;
      organizationId: string;
      organizationName: string;
    }[];
  }[],
): SwitchableProperty[] {
  const found = new Map<string, SwitchableProperty & { segments: string[] }>();
  for (const destination of destinations) {
    for (const property of destination.properties) {
      const entry = found.get(property.propertyId) ?? {
        propertyId: property.propertyId,
        propertyName: property.propertyName,
        organizationId: property.organizationId,
        organizationName: property.organizationName,
        segments: [],
      };
      if (!entry.segments.includes(destination.segment)) {
        entry.segments.push(destination.segment);
      }
      found.set(property.propertyId, entry);
    }
  }
  return [...found.values()].sort(
    (a, b) =>
      a.organizationName.localeCompare(b.organizationName) ||
      a.organizationId.localeCompare(b.organizationId) ||
      a.propertyName.localeCompare(b.propertyName),
  );
}

/**
 * Where choosing a Property lands: the page being viewed when it is open
 * there, otherwise Today, otherwise the first destination open there. Only the
 * page's own segment — a detail beneath it belongs to the Property being left.
 */
export function switchTarget(
  current: string | undefined,
  segments: readonly string[],
): string | undefined {
  if (current && segments.includes(current)) return current;
  if (segments.includes("today")) return "today";
  return segments[0];
}

/**
 * The page "up" and "home" lead to at a Property: Today, or — where Today is
 * switched off there — the page a switch to that Property lands on. Today sends
 * a Property it does not list to another Property's day, which is a switch
 * nobody asked for (audit 2026-11-07, D-01). Unknown segments mean Today, as
 * before.
 */
export function homeSegment(segments: readonly string[] | undefined): string {
  return switchTarget(undefined, segments ?? []) ?? "today";
}

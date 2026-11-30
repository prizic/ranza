"use server";

import { revalidatePath } from "next/cache";
import type { NoticeSeverity, PortalInfoFields } from "@ranza/guest-services";
import { gateOf } from "../lib/screens";
import { endOfDayIn } from "../lib/zoned-instant";
import { getComposition } from "./composition";
import { runDesk } from "./desk-command";
import type { DeskOutcome } from "./desk-outcome";
import { screenProperties } from "./viewer";

/**
 * What a Property tells its Residents in the Portal: a notice published or
 * ended, and the facts every Resident is shown. Who may do either is the
 * database's answer (ADR 0012); nothing here checks a permission.
 */

function revalidateGuestExperience(locale: string): void {
  revalidatePath(`/${locale}/guest-experience`);
}

/**
 * A notice that runs "until the 14th" ends when the 14th ends where its
 * Residents are. The zone is the Property's own, read here and not taken from
 * the form: the browser's clock, and this server's, are neither of them it.
 */
async function endInstant(
  propertyId: string,
  endsOn: string,
): Promise<Date | "invalid" | "refused"> {
  const properties = await screenProperties(gateOf("guest-experience"));
  const property = properties.find(
    (candidate) => candidate.propertyId === propertyId,
  );
  if (!property) return "refused";
  return endOfDayIn(endsOn, property.timezone) ?? "invalid";
}

export async function publishNotice(input: {
  locale: string;
  propertyId: string;
  title: string;
  body: string;
  severity: NoticeSeverity;
  requiresAcknowledgment: boolean;
  /** `YYYY-MM-DD`: the day it ends, or null to run until somebody ends it. */
  endsOn: string | null;
}): Promise<DeskOutcome> {
  return runDesk(
    "notice.publish",
    { locale: input.locale, ids: [input.propertyId] },
    async (userId) => {
      const expiresAt =
        input.endsOn === null
          ? null
          : await endInstant(input.propertyId, input.endsOn);
      if (expiresAt === "refused") return { status: "refused" };
      if (expiresAt === "invalid") {
        return { status: "invalid", field: "expiresAt" };
      }
      await getComposition().guestServices.publishAnnouncement(
        userId,
        input.propertyId,
        {
          title: input.title,
          body: input.body,
          severity: input.severity,
          requiresAcknowledgment: input.requiresAcknowledgment,
          expiresAt,
        },
      );
      return {};
    },
    () => revalidateGuestExperience(input.locale),
  );
}

export async function endNotice(input: {
  locale: string;
  announcementId: string;
}): Promise<DeskOutcome> {
  return runDesk(
    "notice.end",
    { locale: input.locale, ids: [input.announcementId] },
    async (userId) => {
      await getComposition().guestServices.endAnnouncement(
        userId,
        input.announcementId,
      );
    },
    () => revalidateGuestExperience(input.locale),
  );
}

export async function savePortalInformation(input: {
  locale: string;
  propertyId: string;
  fields: PortalInfoFields;
}): Promise<DeskOutcome> {
  return runDesk(
    "portal_info.save",
    { locale: input.locale, ids: [input.propertyId] },
    async (userId) => {
      await getComposition().guestServices.savePortalInfo(
        userId,
        input.propertyId,
        input.fields,
      );
    },
    () => revalidateGuestExperience(input.locale),
  );
}

"use server";

import { revalidatePath } from "next/cache";
import { isSupportedLocale } from "@ranza/i18n";
import {
  ResidentInputError,
  ResidentRefusedError,
  type ResidentRefusal,
  type ServiceCategory,
} from "@ranza/stays";
import type { PortalOutcome, RefusedStatus } from "../lib/outcome";
import { getComposition } from "./composition";
import { describeFailure } from "./self-service";
import { telemetry } from "./telemetry";
import { currentViewer } from "./viewer";

/**
 * What a Resident does in the Portal, as server actions (RANZ-97).
 *
 * Each one reads the viewer from the session and never from its arguments, takes
 * the Stay id from the screen and lets the database prove it is theirs, and
 * answers a `PortalOutcome` — a status the screen words, never a sentence and
 * never an error for a refusal, because a refusal is an answer.
 *
 * Every outcome is one semantic event, `noun.verb`, with who (an id), which Stay,
 * and how it ended. What the Resident typed — titles, details, reasons, places —
 * is never in it, and neither is an error's message, which a driver fills with
 * the statement's parameters. A failure that is not a refusal is logged as an
 * error and shown as the generic failure; an action that throws would be
 * reported by `onRequestError`, but the screen would lose its form, so none does.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const REFUSAL_STATUS: Readonly<Record<ResidentRefusal, RefusedStatus>> = {
  unavailable: "unavailable",
  too_many_open: "too_many_open",
  nights: "nights",
  notice: "notice",
  not_waiting: "not_waiting",
};

type Done = Extract<PortalOutcome, { status: "done" }>;

/** Runs one command as the viewer and turns how it ended into an outcome and an event. */
async function perform(
  event: string,
  scope: { locale: string; stayId: string },
  revalidate: readonly string[],
  work: (userId: string) => Promise<Done>,
): Promise<PortalOutcome> {
  const { logger } = telemetry();
  if (!isSupportedLocale(scope.locale) || !UUID.test(scope.stayId)) {
    return { status: "invalid" };
  }
  const viewer = await currentViewer();
  if (!viewer) {
    logger.warn(event, { operation: event, meta: { outcome: "signed_out" } });
    return { status: "signed_out" };
  }
  const meta = { actorId: viewer.userId, stayId: scope.stayId };

  try {
    const done = await work(viewer.userId);
    logger.info(event, {
      operation: event,
      meta: { ...meta, outcome: "done" },
    });
    for (const path of revalidate) {
      revalidatePath(`/${scope.locale}/${path}`);
    }
    return done;
  } catch (error: unknown) {
    if (error instanceof ResidentRefusedError) {
      logger.info(event, {
        operation: event,
        meta: { ...meta, outcome: "refused", reason: error.reason },
      });
      return { status: REFUSAL_STATUS[error.reason] };
    }
    if (error instanceof ResidentInputError) {
      logger.info(event, {
        operation: event,
        meta: { ...meta, outcome: "invalid" },
      });
      return { status: "invalid" };
    }
    logger.error(event, {
      operation: event,
      meta: { ...meta, outcome: "failed", ...describeFailure(error) },
    });
    return { status: "failed" };
  }
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

/** A field that is optional: absent or empty is `null`, anything else must be text. */
function optionalTextOf(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return typeof value === "string" ? value : undefined;
}

export async function askForService(
  locale: string,
  stayId: string,
  input: {
    category: ServiceCategory;
    title: string;
    details: string | null;
  },
): Promise<PortalOutcome> {
  const category = textOf(input?.category) as ServiceCategory | null;
  const title = textOf(input?.title);
  const details = optionalTextOf(input?.details);
  if (category === null || title === null || details === undefined) {
    return { status: "invalid" };
  }
  return perform(
    "service_request.created",
    { locale, stayId },
    ["requests"],
    async (userId) => {
      const made = await getComposition().stays.askForService(userId, stayId, {
        category,
        title,
        details,
      });
      return { status: "done", number: made.number };
    },
  );
}

export async function reportFault(
  locale: string,
  stayId: string,
  input: { title: string; details: string | null; location: string | null },
): Promise<PortalOutcome> {
  const title = textOf(input?.title);
  const details = optionalTextOf(input?.details);
  const location = optionalTextOf(input?.location);
  if (title === null || details === undefined || location === undefined) {
    return { status: "invalid" };
  }
  return perform(
    "fault.reported",
    { locale, stayId },
    ["requests"],
    async (userId) => {
      const made = await getComposition().stays.reportFault(userId, stayId, {
        title,
        details,
        location,
      });
      return { status: "done", number: made.number };
    },
  );
}

export async function requestLeave(
  locale: string,
  stayId: string,
  input: { fromNight: string; toNight: string; reason: string },
): Promise<PortalOutcome> {
  const fromNight = textOf(input?.fromNight);
  const toNight = textOf(input?.toNight);
  const reason = textOf(input?.reason);
  if (
    fromNight === null ||
    toNight === null ||
    reason === null ||
    !DAY.test(fromNight) ||
    !DAY.test(toNight)
  ) {
    return { status: "invalid" };
  }
  return perform(
    "leave_request.created",
    { locale, stayId },
    ["leave"],
    async (userId) => {
      await getComposition().stays.requestLeave(userId, stayId, {
        fromNight,
        toNight,
        reason,
      });
      return { status: "done" };
    },
  );
}

export async function withdrawLeave(
  locale: string,
  stayId: string,
  requestId: string,
): Promise<PortalOutcome> {
  if (typeof requestId !== "string" || !UUID.test(requestId)) {
    return { status: "invalid" };
  }
  return perform(
    "leave_request.withdrawn",
    { locale, stayId },
    ["leave"],
    async (userId) => {
      await getComposition().stays.withdrawLeave(userId, stayId, requestId);
      return { status: "done" };
    },
  );
}

export async function acknowledgeAnnouncement(
  locale: string,
  stayId: string,
  announcementId: string,
): Promise<PortalOutcome> {
  if (typeof announcementId !== "string" || !UUID.test(announcementId)) {
    return { status: "invalid" };
  }
  return perform(
    "announcement.acknowledged",
    { locale, stayId },
    ["announcements", "stay"],
    async (userId) => {
      const at = await getComposition().stays.acknowledgeAnnouncement(
        userId,
        stayId,
        announcementId,
      );
      return { status: "done", at };
    },
  );
}

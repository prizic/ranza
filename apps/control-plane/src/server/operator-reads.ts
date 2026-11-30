import "server-only";
import { forbidden, notFound } from "next/navigation";
import {
  ControlPlaneError,
  type AuditFilter,
  type OrganizationStatus,
} from "@ranza/control-plane";
import { getComposition } from "./composition";
import { telemetry } from "./telemetry";
import type { OperatorViewer } from "./viewer";

/**
 * What a page reads, as the operator its funnel resolved.
 *
 * A refusal the database makes is an answer, not a crash: a role that may not
 * see something gets the 403 screen and a record of the attempt, a thing that
 * is not there gets the 404. Anything else — a dropped connection, a bug — is
 * rethrown for the error boundary and `onRequestError` to record.
 */
async function reading<T>(
  viewer: OperatorViewer,
  what: string,
  run: (
    controlPlane: ReturnType<typeof getComposition>["controlPlane"],
  ) => Promise<T>,
): Promise<T> {
  try {
    return await run(getComposition().controlPlane);
  } catch (error) {
    if (error instanceof ControlPlaneError) {
      telemetry().logger.warn("operator.read_refused", {
        meta: { what, code: error.code, userId: viewer.userId },
      });
      if (error.code === "not_found") notFound();
      forbidden();
    }
    throw error;
  }
}

export const loadOverview = (viewer: OperatorViewer) =>
  reading(viewer, "overview", (cp) => cp.platformHealth(viewer.userId));

export const loadOrganizations = (
  viewer: OperatorViewer,
  filter: {
    search?: string;
    status?: OrganizationStatus;
    limit: number;
    offset: number;
  },
) =>
  reading(viewer, "organizations", (cp) =>
    cp.listOrganizations(viewer.userId, filter),
  );

export const loadOrganization = (viewer: OperatorViewer, id: string) =>
  reading(viewer, "organization", (cp) =>
    cp.getOrganization(viewer.userId, id),
  );

export const loadDeadLetters = (
  viewer: OperatorViewer,
  page: { limit: number; offset: number },
) =>
  reading(viewer, "dead_letters", (cp) =>
    cp.listDeadLetters(viewer.userId, page),
  );

export const loadAudit = (viewer: OperatorViewer, filter: AuditFilter) =>
  reading(viewer, "audit", (cp) => cp.listAuditRecords(viewer.userId, filter));

/** The one lookup that is itself a read of a person: by exact address only. */
export const loadSupportedUser = (viewer: OperatorViewer, email: string) =>
  reading(viewer, "support_lookup", (cp) =>
    cp.lookupUser(viewer.userId, email),
  );

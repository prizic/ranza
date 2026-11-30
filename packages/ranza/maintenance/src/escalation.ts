import { withOrganizationContext } from "@ranza/db";
import { recordWithin } from "@ranza/platform-audit";
import {
  EscalationRefusedError,
  MaintenanceInputError,
  MaintenanceRefusedError,
  PART_NAME,
  PART_NOTE,
  PART_QUANTITY,
  PartRefusedError,
  PRIORITIES,
  TITLE,
  VENDOR_EMAIL,
  VENDOR_NAME,
  VENDOR_NOTE,
  VENDOR_PHONE,
  VENDOR_TRADE,
  type PartInput,
  type PartUsed,
  type Priority,
  type Vendor,
  type VendorInput,
} from "./contracts";
import type { MaintenanceDeps } from "./ports";
import { CHECK_VIOLATION, raised, refusal, UNIQUE_VIOLATION } from "./refusals";

/**
 * A fault raised from somewhere else, the vendors a Property calls out, and the
 * parts fitted (MT-DEF-12).
 *
 * Who may do each is the database's answer, in `app.escalate_service_request_to_maintenance`,
 * `app.report_room_issue_to_maintenance` and the policies on the two tables;
 * this file words what they refuse. Nothing here records a price: what a repair
 * cost is on the work order, once.
 */

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function bounded(
  value: string | null,
  max: number,
  what: string,
  min = 0,
): string | null {
  const text = (value ?? "").trim();
  if (text.length === 0 && min === 0) return null;
  if (text.length < Math.max(min, 1) || text.length > max) {
    throw new MaintenanceInputError(
      `${what} is ${min > 0 ? `between ${min} and ${max}` : `at most ${max}`} characters`,
    );
  }
  return text;
}

/** As `bounded`, for a field that must be there. */
function required(
  value: string,
  max: number,
  what: string,
  min: number,
): string {
  const text = bounded(value, max, what, min);
  if (text === null) {
    throw new MaintenanceInputError(`${what} is required`);
  }
  return text;
}

function boundedVendor(input: VendorInput): VendorInput {
  const email = bounded(
    input.email,
    VENDOR_EMAIL.max,
    "an email",
  )?.toLowerCase();
  if (email !== undefined && !EMAIL.test(email)) {
    throw new MaintenanceInputError("that is not an email address");
  }
  return {
    name: required(input.name, VENDOR_NAME.max, "a name", VENDOR_NAME.min),
    trade: bounded(input.trade, VENDOR_TRADE.max, "a trade"),
    phone: bounded(input.phone, VENDOR_PHONE.max, "a telephone number"),
    email: email ?? null,
    note: bounded(input.note, VENDOR_NOTE.max, "a note"),
  };
}

function priorityOf(value: Priority | undefined): Priority {
  const priority = value ?? "this_week";
  if (!PRIORITIES.includes(priority)) {
    throw new MaintenanceInputError("that is not a priority");
  }
  return priority;
}

/** What the escalation functions raise for the two things a desk can fix. */
function escalationRefusal(error: unknown): Error {
  if (raised(error, "RZM01")) return new EscalationRefusedError("unavailable");
  if (raised(error, "RZM02")) return new EscalationRefusedError("needs_room");
  return refusal(error);
}

/** A vendor already named so at the Property, or an address the table refused. */
function vendorRefusal(error: unknown): Error {
  if (raised(error, UNIQUE_VIOLATION)) {
    return new MaintenanceInputError("a vendor of that name is already listed");
  }
  if (raised(error, CHECK_VIOLATION)) {
    return new MaintenanceInputError("that is not a vendor the list accepts");
  }
  return refusal(error);
}

export function createEscalationCommands(deps: MaintenanceDeps) {
  /** Raises a service request to a work order, once (MT-DEF-12). */
  async function escalateServiceRequest(
    userId: string,
    serviceRequestId: string,
    options: { priority?: Priority; unitId?: string | null } = {},
  ): Promise<{ requestId: string; number: number }> {
    const priority = priorityOf(options.priority);
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let created: { requestId: string }[];
      try {
        created = await tx.$queryRaw`
          select app.escalate_service_request_to_maintenance(
                   ${serviceRequestId}::uuid, ${priority},
                   ${options.unitId ?? null}::uuid) as "requestId"
        `;
      } catch (error: unknown) {
        throw escalationRefusal(error);
      }
      const [made] = created;
      if (!made) throw new MaintenanceRefusedError();

      const [request] = await tx.$queryRaw<
        { number: number; organizationId: string; propertyId: string }[]
      >`
        select number, organization_id as "organizationId",
               property_id as "propertyId"
          from public.maintenance_requests
         where id = ${made.requestId}::uuid
      `;
      if (!request) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: request.organizationId,
        locationId: request.propertyId,
        actorId: userId,
        action: "maintenance_request.escalated",
        subjectType: "maintenance_request",
        subjectId: made.requestId,
        context: { source: "guest_service", serviceRequestId, priority },
      });
      return { requestId: made.requestId, number: request.number };
    });
  }

  /** Raises what housekeeping found in a room to a work order (MT-DEF-12). */
  async function reportRoomIssue(
    userId: string,
    unitId: string,
    input: { title: string; details: string | null; priority?: Priority },
  ): Promise<{ requestId: string; number: number }> {
    const title = required(input.title, TITLE.max, "a title", TITLE.min);
    const details = bounded(input.details, 2000, "details");
    const priority = priorityOf(input.priority);
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let created: { requestId: string }[];
      try {
        created = await tx.$queryRaw`
          select app.report_room_issue_to_maintenance(
                   ${unitId}::uuid, ${title}, ${details}, ${priority}
                 ) as "requestId"
        `;
      } catch (error: unknown) {
        throw escalationRefusal(error);
      }
      const [made] = created;
      if (!made) throw new MaintenanceRefusedError();

      const [request] = await tx.$queryRaw<
        { number: number; organizationId: string; propertyId: string }[]
      >`
        select number, organization_id as "organizationId",
               property_id as "propertyId"
          from public.maintenance_requests
         where id = ${made.requestId}::uuid
      `;
      if (!request) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: request.organizationId,
        locationId: request.propertyId,
        actorId: userId,
        action: "maintenance_request.escalated",
        subjectType: "maintenance_request",
        subjectId: made.requestId,
        context: { source: "housekeeping", unitId, priority },
      });
      return { requestId: made.requestId, number: request.number };
    });
  }

  /** The Property's vendors, retired ones last. Empty for anybody who may not manage. */
  async function listVendors(
    userId: string,
    propertyId: string,
  ): Promise<Vendor[]> {
    return withOrganizationContext(
      deps.db,
      { userId },
      (tx) =>
        tx.$queryRaw<Vendor[]>`
        select id as "vendorId", name, trade, phone, email, note,
               retired_at is not null as retired
          from public.maintenance_vendors
         where property_id = ${propertyId}::uuid
         order by retired_at is not null, lower(name)
      `,
    );
  }

  async function addVendor(
    userId: string,
    propertyId: string,
    input: VendorInput,
  ): Promise<{ vendorId: string }> {
    const vendor = boundedVendor(input);
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let added: { vendorId: string; organizationId: string }[];
      try {
        added = await tx.$queryRaw`
          insert into public.maintenance_vendors
            (organization_id, property_id, name, trade, phone, email, note)
          select property.organization_id, property.id, ${vendor.name},
                 ${vendor.trade}, ${vendor.phone}, ${vendor.email}, ${vendor.note}
            from public.properties as property
           where property.id = ${propertyId}::uuid
          returning id as "vendorId", organization_id as "organizationId"
        `;
      } catch (error: unknown) {
        throw vendorRefusal(error);
      }
      const [row] = added;
      if (!row) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: propertyId,
        actorId: userId,
        action: "maintenance_vendor.added",
        subjectType: "maintenance_vendor",
        subjectId: row.vendorId,
        context: { trade: vendor.trade },
      });
      return { vendorId: row.vendorId };
    });
  }

  async function changeVendor(
    userId: string,
    vendorId: string,
    input: VendorInput,
  ): Promise<void> {
    const vendor = boundedVendor(input);
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      let changed: { organizationId: string; propertyId: string }[];
      try {
        changed = await tx.$queryRaw`
          update public.maintenance_vendors
             set name = ${vendor.name}, trade = ${vendor.trade},
                 phone = ${vendor.phone}, email = ${vendor.email},
                 note = ${vendor.note}
           where id = ${vendorId}::uuid
          returning organization_id as "organizationId",
                    property_id as "propertyId"
        `;
      } catch (error: unknown) {
        throw vendorRefusal(error);
      }
      const [row] = changed;
      if (!row) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: row.propertyId,
        actorId: userId,
        action: "maintenance_vendor.changed",
        subjectType: "maintenance_vendor",
        subjectId: vendorId,
        context: { trade: vendor.trade },
      });
    });
  }

  async function setVendorRetired(
    userId: string,
    vendorId: string,
    retired: boolean,
    action: string,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      let changed: { organizationId: string; propertyId: string }[];
      try {
        changed = await tx.$queryRaw`
          update public.maintenance_vendors
             set retired_at = case when ${retired}::boolean then now() end
           where id = ${vendorId}::uuid
             and (retired_at is null) = ${retired}::boolean
          returning organization_id as "organizationId",
                    property_id as "propertyId"
        `;
      } catch (error: unknown) {
        throw refusal(error);
      }
      const [row] = changed;
      if (!row) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: row.propertyId,
        actorId: userId,
        action,
        subjectType: "maintenance_vendor",
        subjectId: vendorId,
        context: {},
      });
    });
  }

  /** Takes a vendor off the list. Never deletes one: past work orders name them. */
  function retireVendor(userId: string, vendorId: string) {
    return setVendorRetired(
      userId,
      vendorId,
      true,
      "maintenance_vendor.retired",
    );
  }

  function reinstateVendor(userId: string, vendorId: string) {
    return setVendorRetired(
      userId,
      vendorId,
      false,
      "maintenance_vendor.reinstated",
    );
  }

  /** Sends a work order to a vendor from the list, or takes it back (null). */
  async function assignVendor(
    userId: string,
    requestId: string,
    vendorId: string | null,
  ): Promise<void> {
    await withOrganizationContext(deps.db, { userId }, async (tx) => {
      let changed: { organizationId: string; propertyId: string }[];
      try {
        changed = await tx.$queryRaw`
          update public.maintenance_requests
             set vendor_id = ${vendorId}::uuid
           where id = ${requestId}::uuid
          returning organization_id as "organizationId",
                    property_id as "propertyId"
        `;
      } catch (error: unknown) {
        throw refusal(error);
      }
      const [row] = changed;
      if (!row) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: row.propertyId,
        actorId: userId,
        action: "maintenance_request.vendor_assigned",
        subjectType: "maintenance_request",
        subjectId: requestId,
        context: { vendorId },
      });
    });
  }

  async function listParts(
    userId: string,
    requestId: string,
  ): Promise<PartUsed[]> {
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      const rows = await tx.$queryRaw<
        {
          partId: string;
          name: string;
          quantity: number;
          note: string | null;
          recordedAt: Date;
          recordedBy: string;
        }[]
      >`
        select id as "partId", name, quantity, note,
               recorded_at as "recordedAt", recorded_by as "recordedBy"
          from public.maintenance_parts_used
         where request_id = ${requestId}::uuid
         order by recorded_at, id
      `;
      return rows.map((row) => ({
        ...row,
        recordedAt: row.recordedAt.toISOString(),
      }));
    });
  }

  /** Records a part fitted. A wrong line is answered by another, never edited. */
  async function recordPart(
    userId: string,
    requestId: string,
    input: PartInput,
  ): Promise<{ partId: string }> {
    const name = required(
      input.name,
      PART_NAME.max,
      "a part name",
      PART_NAME.min,
    );
    const note = bounded(input.note, PART_NOTE.max, "a note");
    if (
      !Number.isInteger(input.quantity) ||
      input.quantity < PART_QUANTITY.min ||
      input.quantity > PART_QUANTITY.max
    ) {
      throw new MaintenanceInputError(
        `a quantity is a whole number from ${PART_QUANTITY.min} to ${PART_QUANTITY.max}`,
      );
    }
    return withOrganizationContext(deps.db, { userId }, async (tx) => {
      let added: {
        partId: string;
        organizationId: string;
        propertyId: string;
      }[];
      try {
        added = await tx.$queryRaw`
          insert into public.maintenance_parts_used
            (organization_id, property_id, request_id, name, quantity, note)
          select request.organization_id, request.property_id, request.id,
                 ${name}, ${input.quantity}::int, ${note}
            from public.maintenance_requests as request
           where request.id = ${requestId}::uuid
          returning id as "partId", organization_id as "organizationId",
                    property_id as "propertyId"
        `;
      } catch (error: unknown) {
        if (raised(error, "RZM03")) throw new PartRefusedError();
        throw refusal(error);
      }
      const [row] = added;
      if (!row) throw new MaintenanceRefusedError();

      await recordWithin(tx, {
        organizationId: row.organizationId,
        locationId: row.propertyId,
        actorId: userId,
        action: "maintenance_request.part_recorded",
        subjectType: "maintenance_request",
        subjectId: requestId,
        context: { quantity: input.quantity },
      });
      return { partId: row.partId };
    });
  }

  return {
    escalateServiceRequest,
    reportRoomIssue,
    listVendors,
    addVendor,
    changeVendor,
    retireVendor,
    reinstateVendor,
    assignVendor,
    listParts,
    recordPart,
  };
}

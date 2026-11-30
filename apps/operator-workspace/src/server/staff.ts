"use server";

import { revalidatePath } from "next/cache";
import { getTranslations } from "next-intl/server";
import {
  isSupportedLocale,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import { shippedRoleOf } from "../features/staff/labels";
import {
  AlreadyAMemberError,
  LastAdministratorError,
  ReachChangedMeanwhileError,
  RoleChangedMeanwhileError,
  RoleIsHeldError,
  RoleRetiredError,
  StaffRefusedError,
  type Role,
  type StaffMember,
} from "@ranza/staff";
import { getComposition } from "./composition";
import { workspaceOrigin, type InvitationEmail } from "./invitation-mail";
import { currentViewer } from "./viewer";

/**
 * The roster, and the commands that change it.
 *
 * Same funnel as every other write (ADR 0007): the session is resolved here and
 * the module runs the work inside a request context. Nothing on this path asks
 * whether the viewer may administer staff — the policies answer, and a check in
 * front of them would be the weaker of the two while inviting somebody to trust
 * it instead.
 */

/**
 * What a form shows afterwards.
 *
 * `refused` covers every reason a command did not happen: no staff authority,
 * out of reach, a Subscription that has lapsed, an Organization that is not
 * there. They are one outcome because telling them apart would confirm that an
 * Organization the viewer cannot see exists. `lastAdministrator` is separate
 * because it is the one refusal the actor can act on — find another Owner
 * first.
 *
 * What is not one of the module's refusals is a fault, and is logged before it
 * is shown as `refused`. Shown that way because telling it apart would say too
 * much; logged because that is how F-1 hid: every role change failed, the
 * screen said "refused", and nothing anywhere recorded why.
 */
export type StaffOutcome =
  | "idle"
  | "done"
  | "alreadyAMember"
  | "lastAdministrator"
  | "roleIsHeld"
  | "roleChangedMeanwhile"
  | "reachChangedMeanwhile"
  | "roleRetired"
  | "refused";

/**
 * What an invitation leaves on the screen: a link somebody has to pass on.
 * A renewed link and a person added back leave the same thing.
 */
export interface InviteOutcome {
  state: StaffOutcome;
  /**
   * Shown once, to whoever created it, and only the token's digest is stored,
   * so this is the only moment it exists in a readable form. It is also
   * emailed (ADR 0069), but the email can fail or never arrive, so the link
   * stays on the screen to be passed on by hand.
   */
  token?: string;
  expiresAt?: string;
  /** Whether the email that goes with the link was queued. */
  email?: InvitationEmail;
}

const NIL_SCOPE = "00000000-0000-0000-0000-000000000000";

/**
 * Queues the email that goes with an invitation link, in the inviter's
 * language: the recipient's is not known until they open it.
 *
 * Its own transaction, after the link was made, so a queue that is down never
 * costs somebody the link: the answer is `failed` and the screen says to pass
 * the link on, which is what every invitation did before there was mail. The
 * failure is logged with ids and never the address.
 */
async function emailInvitation(
  inviterId: string,
  organizationId: string,
  locale: SupportedLocale,
  issued: { token: string; expiresAt: string },
): Promise<InvitationEmail> {
  try {
    const staff = getComposition().staff;
    const [origin, link] = await Promise.all([
      workspaceOrigin(),
      staff.invitationState(issued.token),
    ]);
    if (!origin || !link) {
      throw new Error("the invitation could not be read back to be emailed");
    }
    const shipped = shippedRoleOf({
      key: link.roleKey,
      organizationId: link.roleScopeId === NIL_SCOPE ? null : link.roleScopeId,
    });
    const roleName = shipped
      ? (await getTranslations({ locale }))(`staff.roles.${shipped}`)
      : link.roleName;
    await getComposition().invitationMail.staff(inviterId, {
      organizationId,
      locale,
      recipientEmail: link.email,
      organizationName: link.organizationName,
      roleName,
      acceptUrl: `${origin}${localizeHref(locale, "accept-invitation")}?token=${encodeURIComponent(issued.token)}`,
      expiresAt: issued.expiresAt,
    });
    return "queued";
  } catch (error: unknown) {
    console.error(
      "staff.invitation_email_failed",
      { organizationId, userId: inviterId },
      error,
    );
    return "failed";
  }
}

function outcomeFor(error: unknown): StaffOutcome {
  if (error instanceof AlreadyAMemberError) return "alreadyAMember";
  if (error instanceof LastAdministratorError) return "lastAdministrator";
  if (error instanceof RoleIsHeldError) return "roleIsHeld";
  if (error instanceof RoleChangedMeanwhileError) return "roleChangedMeanwhile";
  if (error instanceof ReachChangedMeanwhileError)
    return "reachChangedMeanwhile";
  if (error instanceof RoleRetiredError) return "roleRetired";
  if (!(error instanceof StaffRefusedError)) {
    console.error("staff command failed", error);
  }
  return "refused";
}

function revalidateRoster(locale: string): void {
  revalidatePath(`/${locale}/people`);
}

/**
 * A role option, back into the pair the module wants.
 *
 * `<scope>:<key>`, where an empty scope means a role Ranza ships. The pair is
 * what the database keys on, and sending only the key would resolve an
 * Organization's own role to the shipped one that happens to share its name.
 */
function roleFrom(value: string): { roleKey: string; roleScopeId?: string } {
  const separator = value.indexOf(":");
  if (separator < 0) return { roleKey: value };
  const scope = value.slice(0, separator);
  const roleKey = value.slice(separator + 1);
  return scope ? { roleKey, roleScopeId: scope } : { roleKey };
}

/**
 * Who works here.
 *
 * The Organization comes from the viewer's own reach rather than from the
 * request, so a crafted form cannot ask for another one — and if it did, the
 * policies would answer with nothing anyway.
 */
export async function readRoster(
  organizationId: string,
): Promise<readonly StaffMember[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().staff.readRoster(
    { userId: viewer.userId },
    organizationId,
  );
}

export async function inviteStaffMember(
  _previous: InviteOutcome,
  form: FormData,
): Promise<InviteOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { state: "refused" };

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return { state: "refused" };

  const propertyIds = form
    .getAll("properties")
    .map(String)
    .filter((value) => value.length > 0);

  const organizationId = String(form.get("organization") ?? "");
  try {
    const invited = await getComposition().staff.invite(
      { userId: viewer.userId },
      {
        organizationId,
        email: String(form.get("email") ?? ""),
        ...roleFrom(String(form.get("role") ?? "")),
        accessScope:
          form.get("scope") === "organization_wide"
            ? "organization_wide"
            : "assigned_properties",
        propertyIds,
      },
    );
    revalidateRoster(locale);
    return {
      state: "done",
      token: invited.token,
      expiresAt: invited.expiresAt,
      email: await emailInvitation(
        viewer.userId,
        organizationId,
        locale,
        invited,
      ),
    };
  } catch (error) {
    return { state: outcomeFor(error) };
  }
}

/**
 * The form names the role the actor was shown the member holding (`expected`),
 * and a form that does not is a fault, not a refusal: an old client would
 * otherwise change a role it had never checked (SP-S1-45).
 */
export async function changeStaffRole(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, async (staff, viewer, locale) => {
    const expected = String(form.get("expected") ?? "");
    if (!expected) {
      throw new TypeError("a role change names the role it was shown");
    }
    try {
      await staff.changeRole(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          userId: String(form.get("member") ?? ""),
          expected: roleFrom(expected),
          ...roleFrom(String(form.get("role") ?? "")),
        },
      );
    } catch (error) {
      // The screen behind the dialog is out of date; the answer refreshes it.
      if (
        error instanceof RoleChangedMeanwhileError ||
        error instanceof RoleRetiredError
      ) {
        revalidateRoster(locale);
      }
      throw error;
    }
    revalidateRoster(locale);
  });
}

/**
 * Sets the Properties somebody reaches (PEOPLE-01).
 *
 * The form carries the set the actor wants and the set they were shown, so a
 * person edited by two administrators at once ends with one change and one
 * refusal rather than the second one quietly undoing the first.
 */
export async function changeStaffProperties(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, async (staff, viewer, locale) => {
    try {
      await staff.setProperties(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          userId: String(form.get("member") ?? ""),
          expected: form.getAll("expected").map(String),
          properties: form.getAll("properties").map(String),
        },
      );
    } catch (error) {
      // The screen behind the dialog is out of date; the answer refreshes it.
      if (error instanceof ReachChangedMeanwhileError) {
        revalidateRoster(locale);
      }
      throw error;
    }
    revalidateRoster(locale);
  });
}

export async function revokeStaffMember(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .revoke(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          userId: String(form.get("member") ?? ""),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

/**
 * A new link for somebody invited who has not yet set a password. The old one
 * stops working in the same transaction.
 */
export async function renewInvitationLink(
  _previous: InviteOutcome,
  form: FormData,
): Promise<InviteOutcome> {
  return linkCommand(form, (staff, viewer, organizationId, userId) =>
    staff.reissueInvitation({ userId: viewer }, { organizationId, userId }),
  );
}

/** Adds back somebody whose revoke is past the undo window, with a new link. */
export async function addBackStaffMember(
  _previous: InviteOutcome,
  form: FormData,
): Promise<InviteOutcome> {
  return linkCommand(form, (staff, viewer, organizationId, userId) =>
    staff.readd({ userId: viewer }, { organizationId, userId }),
  );
}

async function linkCommand(
  form: FormData,
  command: (
    staff: ReturnType<typeof getComposition>["staff"],
    viewerId: string,
    organizationId: string,
    userId: string,
  ) => Promise<{ token: string; expiresAt: string }>,
): Promise<InviteOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return { state: "refused" };

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return { state: "refused" };

  const organizationId = String(form.get("organization") ?? "");
  try {
    const issued = await command(
      getComposition().staff,
      viewer.userId,
      organizationId,
      String(form.get("member") ?? ""),
    );
    revalidateRoster(locale);
    return {
      state: "done",
      token: issued.token,
      expiresAt: issued.expiresAt,
      email: await emailInvitation(
        viewer.userId,
        organizationId,
        locale,
        issued,
      ),
    };
  } catch (error) {
    return { state: outcomeFor(error) };
  }
}

export async function undoStaffRevoke(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .undoRevoke(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          userId: String(form.get("member") ?? ""),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

/** The shape every command above shares: a session, a locale, one call. */
async function run(
  form: FormData,
  command: (
    staff: ReturnType<typeof getComposition>["staff"],
    viewerId: string,
    locale: string,
  ) => Promise<void>,
): Promise<StaffOutcome> {
  const viewer = await currentViewer();
  if (!viewer) return "refused";

  const locale = String(form.get("locale") ?? "");
  if (!isSupportedLocale(locale)) return "refused";

  try {
    await command(getComposition().staff, viewer.userId, locale);
    return "done";
  } catch (error) {
    return outcomeFor(error);
  }
}

/**
 * Every role this Organization may hand out.
 *
 * Shipped and authored in one list, told apart by `organizationId` being null,
 * because that is how the grid reads: the shared reference and this
 * Organization's own additions to it.
 */
export async function readRoles(
  organizationId: string,
): Promise<readonly Role[]> {
  const viewer = await currentViewer();
  if (!viewer) return [];
  return getComposition().staff.readRoles(
    { userId: viewer.userId },
    organizationId,
  );
}

export async function defineRole(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .defineRole(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          name: String(form.get("name") ?? ""),
          permissions: form.getAll("permissions").map(String),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

/**
 * Changes what one of this Organization's own roles may do.
 *
 * The whole set, not a delta: the policy's ceiling is `permissions <@ what the
 * author holds`, which is a question about the resulting set, and sending a
 * single permission would mean the database had to reconstruct the rest.
 */
export async function editRole(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .editRole(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          key: String(form.get("role") ?? ""),
          permissions: form.getAll("permissions").map(String),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

export async function retireRole(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .retireRole(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          key: String(form.get("role") ?? ""),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

export async function reinstateRole(
  _previous: StaffOutcome,
  form: FormData,
): Promise<StaffOutcome> {
  return run(form, (staff, viewer, locale) =>
    staff
      .reinstateRole(
        { userId: viewer },
        {
          organizationId: String(form.get("organization") ?? ""),
          key: String(form.get("role") ?? ""),
        },
      )
      .then(() => revalidateRoster(locale)),
  );
}

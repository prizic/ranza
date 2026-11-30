import type { AuditClient } from "@ranza/platform-audit";

/**
 * The transaction a command runs in, owned by the caller.
 *
 * It must have a request context (`withOrganizationContext`): the policies on
 * every table here ask who is acting, and without one they deny, which is the
 * safe direction. It also carries the audit write, so a change and the record
 * of it commit together or not at all.
 */
export type TasksClient = AuditClient;

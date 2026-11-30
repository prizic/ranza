import {
  CheckCircle2,
  CircleSlash,
  Hourglass,
  PauseCircle,
  TriangleAlert,
  FlaskConical,
  XCircle,
} from "lucide-react";
import { getTranslations } from "next-intl/server";
import type {
  OrganizationStatus,
  SubscriptionStatus,
} from "@ranza/control-plane";

type Tone = "success" | "info" | "warning" | "neutral";

const TONE_TEXT: Record<Tone, string> = {
  success: "text-emerald-800 dark:text-emerald-300",
  info: "text-sky-800 dark:text-sky-300",
  warning: "text-amber-800 dark:text-amber-300",
  neutral: "text-muted-foreground",
};

/**
 * A state as an icon and a word in running text, deliberately not a capsule:
 * the shape and the word carry the state, so it never rests on colour alone.
 */
function StatusText({
  icon: Icon,
  label,
  tone,
}: {
  icon: typeof CheckCircle2;
  label: string;
  tone: Tone;
}) {
  return (
    <span className={`inline-flex items-center gap-1.5 ${TONE_TEXT[tone]}`}>
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {label}
    </span>
  );
}

/**
 * A state, said with a word and a shape as well as a colour. The two states an
 * operator acts on — an Organization that is suspended, a subscription that is
 * past due — are the ones that must not rely on colour alone.
 */
export async function OrganizationStatusBadge({
  status,
}: {
  status: OrganizationStatus;
}) {
  const t = await getTranslations();
  const look = {
    active: { icon: CheckCircle2, tone: "success" },
    pending: { icon: Hourglass, tone: "info" },
    suspended: { icon: PauseCircle, tone: "warning" },
    archived: { icon: CircleSlash, tone: "neutral" },
  } as const;
  return (
    <StatusText
      icon={look[status].icon}
      label={t(`organizationStatus.${status}`)}
      tone={look[status].tone}
    />
  );
}

export async function SubscriptionStatusBadge({
  status,
}: {
  status: SubscriptionStatus;
}) {
  const t = await getTranslations();
  const look = {
    active: { icon: CheckCircle2, tone: "success" },
    trialing: { icon: FlaskConical, tone: "info" },
    past_due: { icon: TriangleAlert, tone: "warning" },
    suspended: { icon: PauseCircle, tone: "warning" },
    cancelled: { icon: XCircle, tone: "neutral" },
  } as const;
  return (
    <StatusText
      icon={look[status].icon}
      label={t(`subscriptionStatus.${status}`)}
      tone={look[status].tone}
    />
  );
}

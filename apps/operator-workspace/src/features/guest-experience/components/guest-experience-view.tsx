"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardList,
  Clock,
  Info,
} from "lucide-react";
import type {
  PortalInfoFields,
  ServiceRequestItem,
  StaffAnnouncement,
  ServiceRequestStaff,
  ServiceRequestUnit,
} from "@ranza/guest-services";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  PageHeader,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ranza/ui";
import { CreateRequestDialog } from "./create-request-dialog";
import type { EscalationAccess } from "./escalate-action";
import { NoticesPanel } from "./notices-panel";
import { PortalInfoPanel } from "./portal-info-panel";
import { RequestsTable } from "./requests-table";

export interface GuestExperienceViewProps {
  announcements: readonly StaffAnnouncement[];
  /** Present where the viewer may raise a request to maintenance. */
  escalation: EscalationAccess | null;
  portalInfo: { fields: PortalInfoFields; mayEdit: boolean };
  requests: readonly ServiceRequestItem[];
  locale: SupportedLocale;
  propertyId: string;
  timeZone?: string;
  units?: readonly ServiceRequestUnit[];
  staff: readonly ServiceRequestStaff[];
  viewerId: string;
  mayCreate: boolean;
  mayManage: boolean;
}

export function GuestExperienceView({
  announcements,
  escalation,
  portalInfo,
  requests,
  locale,
  propertyId,
  timeZone = "UTC",
  units = [],
  staff,
  viewerId,
  mayCreate,
  mayManage,
}: GuestExperienceViewProps) {
  const t = useTranslations("guestExperience");
  const desk = useTranslations("portalDesk");
  const [urgentOnly, setUrgentOnly] = useState(false);
  const [logged, setLogged] = useState<number | null>(null);
  // The table keeps its own tab, search and filters; a new key starts it again
  // on the open requests, which is where a request just logged is.
  const [tableKey, setTableKey] = useState(0);
  const showOpenRequests = () => {
    setUrgentOnly(false);
    setTableKey((key) => key + 1);
    setLogged(null);
  };

  const counts = useMemo(() => {
    let open = 0;
    let urgent = 0;
    let closed = 0;

    for (const r of requests) {
      if (r.status === "new" || r.status === "in_progress") {
        open++;
        if (r.priority === "urgent") urgent++;
      } else {
        closed++;
      }
    }

    return { all: requests.length, open, urgent, closed };
  }, [requests]);

  // Notices and Portal information appear for somebody who can change them, or
  // where there is something to read: a Property that never set the Portal up
  // does not get two empty tabs.
  const showNotices = mayManage || announcements.length > 0;
  const showInfo =
    portalInfo.mayEdit ||
    Object.values(portalInfo.fields).some((value) => value !== null);
  const showTabs = showNotices || showInfo;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        aside={
          mayCreate ? (
            <CreateRequestDialog
              locale={locale}
              onCreated={setLogged}
              propertyId={propertyId}
              units={units}
            />
          ) : null
        }
      >
        {/* h2: the page bar already sets this route's one h1, and the
            Property is named in the bar above. */}
        <h2 className="max-w-prose text-step-0 text-muted-foreground">
          {t("subheading")}
        </h2>
      </PageHeader>

      {logged === null ? null : (
        <p
          className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-muted/40 px-4 py-3 text-step--1"
          role="status"
        >
          {t("requestLogged", { number: logged })}
          <Button onClick={showOpenRequests} size="sm" variant="outline">
            {t("showOpenRequests")}
          </Button>
        </p>
      )}

      {mayManage ? null : (
        <p className="flex items-start gap-2 rounded-lg border bg-muted/40 px-4 py-3 text-step--1 text-muted-foreground">
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {mayCreate ? t("manageNotice") : t("viewOnlyNotice")}
        </p>
      )}

      <Tabs defaultValue="requests">
        {showTabs ? (
          <TabsList className="h-auto! w-full flex-wrap justify-start gap-1 sm:w-fit">
            <TabsTrigger className="h-9! flex-none" value="requests">
              {desk("common.requestsTab")}
            </TabsTrigger>
            {showNotices ? (
              <TabsTrigger className="h-9! flex-none" value="notices">
                {desk("notices.tab")}
              </TabsTrigger>
            ) : null}
            {showInfo ? (
              <TabsTrigger className="h-9! flex-none" value="portal-info">
                {desk("portalInfo.tab")}
              </TabsTrigger>
            ) : null}
          </TabsList>
        ) : null}
        <TabsContent className="mt-6 flex flex-col gap-6" value="requests">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat
              icon={ClipboardList}
              label={t("allRequests")}
              value={counts.all}
            />
            <Stat icon={Clock} label={t("openRequests")} value={counts.open} />
            <button
              aria-pressed={urgentOnly}
              className="rounded-xl text-start focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-pressed:ring-2 aria-pressed:ring-primary"
              onClick={() => setUrgentOnly((on) => !on)}
              title={urgentOnly ? t("urgentFilterOn") : t("urgentFilterHint")}
              type="button"
            >
              <Stat
                icon={AlertTriangle}
                label={t("urgentOpen")}
                value={counts.urgent}
              />
            </button>
            <Stat
              icon={CheckCircle2}
              label={t("resolvedRequests")}
              value={counts.closed}
            />
          </div>

          <RequestsTable
            escalation={escalation}
            key={tableKey}
            locale={locale}
            mayManage={mayManage}
            onClearUrgent={() => setUrgentOnly(false)}
            propertyId={propertyId}
            requests={requests}
            staff={staff}
            timeZone={timeZone}
            urgentOnly={urgentOnly}
            viewerId={viewerId}
          />
        </TabsContent>
        <TabsContent className="mt-6" value="notices">
          <NoticesPanel
            announcements={announcements}
            locale={locale}
            mayPublish={mayManage}
            propertyId={propertyId}
            timeZone={timeZone}
          />
        </TabsContent>
        <TabsContent className="mt-6" value="portal-info">
          <PortalInfoPanel
            fields={portalInfo.fields}
            locale={locale}
            mayEdit={portalInfo.mayEdit}
            propertyId={propertyId}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

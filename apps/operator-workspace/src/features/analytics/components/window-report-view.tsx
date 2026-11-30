"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import type { WindowReport } from "../../../server/analytics";
import type { CrossModuleReport } from "../../../server/analytics-cross-module";
import { PeriodBody } from "./period-body";
import { WindowHeader } from "./window-header";

/**
 * A trailing window — today, the last 7 days or the last 30 — explained as a
 * month is (ANALYTICS-09). It has no previous or next; it is set beside the
 * stretch of the same length before it.
 */
export function WindowReportView({
  cross = null,
  exportHref,
  locale,
  propertyName,
  report,
}: {
  cross?: CrossModuleReport | null;
  exportHref: string;
  locale: SupportedLocale;
  propertyName: string;
  report: WindowReport;
}) {
  const t = useTranslations("analytics.window");

  return (
    <div className="flex flex-col gap-6">
      <WindowHeader
        locale={locale}
        propertyName={propertyName}
        report={report}
      />
      <PeriodBody
        emptyTitle={t("noActivityTitle", { window: t(report.range) })}
        cross={cross}
        exportHref={exportHref}
        locale={locale}
        prior={null}
        priorWindow={report.prior}
        report={report}
      />
    </div>
  );
}

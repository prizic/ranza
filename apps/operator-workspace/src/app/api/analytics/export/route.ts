import { resolveAnalyticsView } from "../../../../server/analytics";
import { analyticsCsv } from "../../../../server/analytics-csv";
import {
  currentViewer,
  propertyCrossModuleReport,
  propertyMonthReport,
  propertyWindowReport,
  unauthenticatedResponse,
} from "../../../../server/viewer";

/**
 * The analytics screen's figures for one Property and period, as a CSV file.
 *
 * This file calls `src/server/` and nothing else, and it decides nothing about
 * who may read what: the report and the cross-department readings come from the
 * same functions, under the same gates, as the screen, so a figure the viewer
 * may not see is an empty `not_available` cell here too (ADR 0080).
 *
 * A Property out of reach, one that has not bought analytics and one that does
 * not exist are all the same bodiless 404, so the route cannot be used to find
 * out which Properties exist.
 */

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request: Request): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();

  const search = new URL(request.url).searchParams;
  const property = search.get("property") ?? "";
  if (!UUID.test(property)) return new Response(null, { status: 404 });

  try {
    const view = resolveAnalyticsView({
      range: search.get("range"),
      month: search.get("month"),
    });
    const report =
      view.kind === "month"
        ? await propertyMonthReport(property, view.month)
        : await propertyWindowReport(property, view.range);
    if (!report) return new Response(null, { status: 404 });
    const cross = await propertyCrossModuleReport(report);
    if (!cross) return unauthenticatedResponse();
    const name =
      "month" in report
        ? report.month
        : `${report.startDate}_${report.endDate}`;
    return new Response(analyticsCsv(report, cross), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="analytics-${name}.csv"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error: unknown) {
    console.error("analytics.export_failed", {
      propertyId: property,
      userId: viewer.userId,
      error,
    });
    return new Response(null, { status: 500 });
  }
}

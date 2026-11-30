import { calendarDay } from "@ranza/i18n";
import type {
  GibDocumentRow,
  GibSeriesRow,
  InvoicePreview,
  KbsDispatchRow,
  KbsQueueRow,
  KbsSettings,
  KvkkRequestRow,
  RetentionRow,
} from "@ranza/turkey-pack";
import { getComposition } from "./composition";
import {
  currentViewer,
  entitledProperties,
  permittedProperties,
} from "./viewer";

/**
 * What the compliance screen reads for one Property (ADR 0083).
 *
 * Each part is read only where the viewer's role may read it, because a read
 * the database would refuse is a failed page and not an empty one. What the
 * viewer may *do* decides the buttons; the database decides again at the write.
 */

export interface ComplianceAbilities {
  /** Reads the settings, series, schedule and register. Changes nothing. */
  view: boolean;
  kbs: boolean;
  gib: boolean;
  kvkk: boolean;
}

export interface ComplianceViewData {
  organizationId: string;
  propertyId: string;
  propertyName: string;
  /** The Property's own today (`YYYY-MM-DD`). */
  today: string;
  timeZone: string;
  can: ComplianceAbilities;
  /** Whether a transport is wired, so a report can be sent and not only exported. */
  canSend: boolean;
  kbs: {
    settings: KbsSettings | null;
    queue: readonly KbsQueueRow[];
    dispatches: readonly KbsDispatchRow[];
  } | null;
  gib: {
    series: readonly GibSeriesRow[];
    documents: readonly GibDocumentRow[];
    /** The Folio being invoiced, when the address names one. */
    folio: InvoicePreview | null;
    /** The address named a Folio that cannot be invoiced here. */
    folioUnavailable: boolean;
  } | null;
  kvkk: {
    retention: readonly RetentionRow[];
    requests: readonly KvkkRequestRow[];
  } | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function complianceViewData(
  propertyId: string,
  options: { folio?: string | undefined } = {},
): Promise<ComplianceViewData | null> {
  const viewer = await currentViewer();
  if (!viewer) return null;
  const entitled = await entitledProperties({
    moduleKey: "turkey_pack",
    capabilityKey: "turkey_pack",
  });
  const property = entitled.find((one) => one.propertyId === propertyId);
  if (!property) return null;

  const held = await Promise.all(
    (["view", "kbs", "gib", "kvkk"] as const).map(async (key) => {
      const reachable = await permittedProperties(
        `compliance.${key}`,
        "turkey_pack",
        "turkey_pack",
      );
      return reachable.some((one) => one.propertyId === propertyId);
    }),
  );
  const [view, kbs, gib, kvkk] = held as [boolean, boolean, boolean, boolean];
  if (!view && !kbs && !gib && !kvkk) return null;

  const pack = getComposition().turkeyPack;
  const { userId } = viewer;
  const organizationId = property.organizationId;

  const [kbsPart, gibPart, kvkkPart] = await Promise.all([
    view || kbs
      ? Promise.all([
          pack.kbsSettings(userId, propertyId),
          kbs ? pack.kbsQueue(userId, propertyId) : Promise.resolve([]),
          pack.kbsDispatches(userId, propertyId),
        ]).then(([settings, queue, dispatches]) => ({
          settings,
          queue: settings?.enabled ? queue : [],
          dispatches,
        }))
      : null,
    view || gib
      ? Promise.all([
          pack.gibSeries(userId, propertyId),
          gib ? pack.gibDocuments(userId, propertyId) : Promise.resolve([]),
        ]).then(async ([series, documents]) => {
          const requested = options.folio;
          if (!gib || !requested) {
            return { series, documents, folio: null, folioUnavailable: false };
          }
          const folio = UUID.test(requested)
            ? await pack.invoicePreview(userId, requested).catch(() => null)
            : null;
          // The page names one Property and the switcher shows it, so a Folio
          // of another is not drawn under this one's name.
          const here = folio && folio.propertyId === propertyId ? folio : null;
          return {
            series,
            documents,
            folio: here,
            folioUnavailable: here === null,
          };
        })
      : null,
    view || kvkk
      ? Promise.all([
          pack.kvkkRetention(userId, organizationId),
          pack.kvkkRequests(userId, organizationId),
        ]).then(([retention, requests]) => ({ retention, requests }))
      : null,
  ]);

  return {
    organizationId,
    propertyId,
    propertyName: property.propertyName,
    today: calendarDay(property.timezone),
    timeZone: property.timezone,
    can: { view, kbs, gib, kvkk },
    canSend: false,
    kbs: kbsPart,
    gib: gibPart,
    kvkk: kvkkPart,
  };
}

/** Whether the viewer may issue a fiscal document at a Property, for the Folio's own link. */
export async function mayIssueFiscalDocument(
  propertyId: string,
): Promise<boolean> {
  const reachable = await permittedProperties(
    "compliance.gib",
    "turkey_pack",
    "turkey_pack",
  );
  return reachable.some((one) => one.propertyId === propertyId);
}

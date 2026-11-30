"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type {
  ItemSummary,
  LocationSummary,
  MovementSummary,
} from "@ranza/adapter-inventory";
import type { SupportedLocale } from "@ranza/i18n";
import { PageHeader, Tabs, TabsList, TabsTrigger } from "@ranza/ui";
import type {
  InventoryQuery,
  InventoryScreen as Data,
} from "../../../server/inventory-screen";
import { INVENTORY_TABS } from "../constants";
import { ItemDialog, LocationDialog } from "./catalogue-dialogs";
import { CountsTab } from "./counts-tab";
import {
  MovementDialog,
  type MovementDraft,
  type MovementKind,
} from "./movement-dialog";
import { MovementsTab } from "./movements-tab";
import { ReverseDialog } from "./reverse-dialog";
import { ItemsTab } from "./items-tab";
import { StockTab } from "./stock-tab";

type DialogRequest =
  | { type: "movement"; draft: MovementDraft }
  | { type: "item"; item: ItemSummary | null }
  | { type: "location"; location: LocationSummary | null }
  | { type: "reverse"; movement: MovementSummary };

/** A request, numbered: each open mounts its dialog afresh, with its own state and key. */
type Dialog = DialogRequest & { token: number };

export interface InventoryLimits {
  sku: number;
  name: number;
  category: number;
  code: number;
}

/**
 * The Inventory screen: four tabs over one Property's stock.
 *
 * The tab, the filters and an open count live in the address, so a view can be
 * linked and survives a reload, and the server reads only what the open tab
 * shows. Every change goes back through a server action whose writes the
 * database gates; `access` only decides which buttons are drawn.
 */
export function InventoryScreen({
  data,
  query,
  locale,
  organizationId,
  propertyId,
  propertyName,
  timeZone,
  limits,
}: {
  data: Data;
  query: InventoryQuery;
  locale: SupportedLocale;
  organizationId: string;
  propertyId: string;
  propertyName: string;
  timeZone: string;
  limits: InventoryLimits;
}) {
  const t = useTranslations("inventory");
  const permissionNames = useTranslations("staff.permissions");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [navigating, startNavigation] = useTransition();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [token, setToken] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const { access } = data;

  const hrefWith = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(searchParams.toString());
      for (const [name, value] of Object.entries(changes)) {
        if (value === null) next.delete(name);
        else next.set(name, value);
      }
      const search = next.toString();
      return search === "" ? pathname : `${pathname}?${search}`;
    },
    [pathname, searchParams],
  );

  const go = useCallback(
    (changes: Record<string, string | null>) =>
      startNavigation(() =>
        router.replace(hrefWith(changes), { scroll: false }),
      ),
    [hrefWith, router],
  );

  const open = (next: DialogRequest) => {
    setToken((current) => current + 1);
    setDialog({ ...next, token });
  };
  const close = useCallback(() => setDialog(null), []);
  const recorded = useCallback(() => setNotice(t("movement.recorded")), [t]);

  const heldAt = useMemo(() => {
    const held = new Map<string, number>();
    for (const row of data.balances.rows) {
      held.set(`${row.itemId}:${row.locationId}`, row.onHandMilli);
    }
    return (itemId: string, locationId: string) =>
      held.get(`${itemId}:${locationId}`) ?? 0;
  }, [data.balances.rows]);

  const defaultCurrency = data.items[0]?.currency ?? "TRY";

  const openMovement = (
    kind: MovementKind,
    itemId?: string,
    locationId?: string,
  ) => open({ type: "movement", draft: { kind, itemId, locationId } });

  if (!access.mayView) {
    return (
      <div className="grid gap-6">
        <PageHeader>
          <p className="max-w-prose text-muted-foreground">
            {t("noView", { permission: permissionNames("viewInventory") })}
          </p>
        </PageHeader>
      </div>
    );
  }

  return (
    <div className="grid gap-6" data-busy={navigating}>
      <PageHeader>
        <p className="max-w-prose text-muted-foreground">
          {t("lead", { property: propertyName })}
        </p>
      </PageHeader>

      {!access.mayManage ? (
        <p className="text-step--1 text-muted-foreground">
          {t("readOnly", { permission: permissionNames("manageInventory") })}
        </p>
      ) : null}
      {notice ? (
        <p className="text-step--1 text-muted-foreground" role="status">
          {notice}
        </p>
      ) : null}

      <Tabs
        onValueChange={(tab) =>
          go({
            tab: tab === "stock" ? null : tab,
            cursor: null,
            count: null,
            low: null,
            location: null,
            item: null,
            type: null,
          })
        }
        value={query.tab}
      >
        <TabsList aria-label={t("tabs.label")}>
          {INVENTORY_TABS.map((tab) => (
            <TabsTrigger key={tab} value={tab}>
              {t(`tabs.${tab}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {query.tab === "stock" ? (
        <StockTab
          balances={data.balances}
          items={data.items}
          locale={locale}
          locationId={query.locationId}
          locations={data.locations}
          lowOnly={query.lowOnly}
          mayManage={access.mayManage}
          onFilter={go}
          onGoToItems={() => go({ tab: "items" })}
          onMove={openMovement}
        />
      ) : null}

      {query.tab === "items" ? (
        <ItemsTab
          items={data.items}
          locale={locale}
          locations={data.locations}
          mayManage={access.mayManage}
          onAddItem={() => open({ type: "item", item: null })}
          onAddLocation={() => open({ type: "location", location: null })}
          onEditItem={(item) => open({ type: "item", item })}
          onEditLocation={(location) => open({ type: "location", location })}
        />
      ) : null}

      {query.tab === "movements" ? (
        <MovementsTab
          hasCursor={query.cursor !== null}
          itemId={query.itemId}
          items={data.items}
          locale={locale}
          locationId={query.locationId}
          locations={data.locations}
          mayAdjust={access.mayAdjust}
          movementType={query.movementType}
          newestHref={hrefWith({ cursor: null })}
          nextHref={
            data.movements.nextCursor
              ? hrefWith({ cursor: data.movements.nextCursor })
              : null
          }
          onFilter={(changes) => go({ ...changes, cursor: null })}
          onReverse={(movement) => open({ type: "reverse", movement })}
          page={data.movements}
          timeZone={timeZone}
        />
      ) : null}

      {query.tab === "counts" ? (
        <CountsTab
          counts={data.counts}
          hrefFor={(countId) => hrefWith({ count: countId })}
          items={data.items}
          locale={locale}
          locations={data.locations}
          mayAdjust={access.mayAdjust}
          mayManage={access.mayManage}
          onOpenCount={(countId) => go({ count: countId })}
          onPosted={(adjustments) =>
            setNotice(t("counts.postedResult", { count: adjustments }))
          }
          openCount={data.openCount}
        />
      ) : null}

      {dialog?.type === "movement" ? (
        <MovementDialog
          draft={dialog.draft}
          items={data.items}
          key={dialog.token}
          locale={locale}
          locations={data.locations}
          onClose={close}
          onDone={recorded}
          onHand={heldAt}
          organizationId={organizationId}
          propertyId={propertyId}
        />
      ) : null}
      {dialog?.type === "item" ? (
        <ItemDialog
          defaultCurrency={defaultCurrency}
          item={dialog.item}
          key={dialog.token}
          limits={limits}
          locale={locale}
          onClose={close}
          onDone={() => setNotice(t("outcomes.done"))}
          organizationId={organizationId}
        />
      ) : null}
      {dialog?.type === "location" ? (
        <LocationDialog
          key={dialog.token}
          limits={limits}
          locale={locale}
          location={dialog.location}
          onClose={close}
          onDone={() => setNotice(t("outcomes.done"))}
          organizationId={organizationId}
          propertyId={propertyId}
        />
      ) : null}
      {dialog?.type === "reverse" ? (
        <ReverseDialog
          key={dialog.token}
          locale={locale}
          movement={dialog.movement}
          onClose={close}
          onDone={() => setNotice(t("outcomes.done"))}
        />
      ) : null}
    </div>
  );
}

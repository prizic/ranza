"use client";

import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ranza/ui";
import { CookingPot, Layers, ReceiptText, Salad } from "lucide-react";
import type { FnbViewData } from "../../../server/food-and-beverage-data";
import { FNB_TABS, type FnbTab } from "../tabs";
import { useAddress } from "../use-fnb-command";
import { KitchenTab } from "./kitchen-tab";
import { MenuTab } from "./menu-tab";
import { PlansTab } from "./plans-tab";
import { PosTab } from "./pos-tab";

const ICONS = {
  pos: ReceiptText,
  kitchen: CookingPot,
  menu: Salad,
  plans: Layers,
} as const;

/**
 * Food and beverage: orders at the till, the kitchen's tickets, what is on
 * sale, and the meal plans of the Guests in house, a tab each. The tab and the
 * open order live in the address, so a view can be linked and survives a
 * reload, and the server reads only what the open tab shows.
 */
export function FoodAndBeverageView({
  data,
  locale,
}: {
  data: FnbViewData;
  locale: SupportedLocale;
}) {
  const t = useTranslations("foodAndBeverage");
  const go = useAddress();

  return (
    <div className="space-y-6">
      <div className="sr-only">
        <h2>{t("heading")}</h2>
      </div>
      <p className="text-step--1 text-muted-foreground">{data.propertyName}</p>
      <Tabs
        className="space-y-4"
        onValueChange={(next) => go({ tab: next, order: null }, "replace")}
        value={data.tab}
      >
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="w-max border border-border bg-muted/60 p-1">
            {FNB_TABS.map((tab: FnbTab) => {
              const Icon = ICONS[tab];
              return (
                <TabsTrigger
                  className="gap-2 text-step--1"
                  data-testid={`fnb-tab-${tab}`}
                  key={tab}
                  value={tab}
                >
                  <Icon aria-hidden="true" className="size-4 max-sm:hidden" />
                  {t(`tabs.${tab}`)}
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        <TabsContent value="pos">
          {data.tab === "pos" ? <PosTab data={data} locale={locale} /> : null}
        </TabsContent>
        <TabsContent value="kitchen">
          {data.tab === "kitchen" ? (
            <KitchenTab data={data} locale={locale} />
          ) : null}
        </TabsContent>
        <TabsContent value="menu">
          {data.tab === "menu" ? <MenuTab data={data} locale={locale} /> : null}
        </TabsContent>
        <TabsContent value="plans">
          {data.tab === "plans" ? (
            <PlansTab data={data} locale={locale} />
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}

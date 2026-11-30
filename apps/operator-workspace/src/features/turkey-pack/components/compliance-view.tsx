"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ranza/ui";
import { FileText, Fingerprint, Scale } from "lucide-react";
import type { ComplianceViewData } from "../../../server/turkey-pack-data";
import { GibTab } from "./gib-tab";
import { KbsTab } from "./kbs-tab";
import { KvkkTab } from "./kvkk-tab";

export type ComplianceTab = "kbs" | "gib" | "kvkk";

/**
 * The Turkey pack's screen: police identity reporting, e-Arşiv / e-Fatura and
 * KVKK, a tab each. The tab is in the address, so a link from a Folio opens on
 * the invoice and Back from it does not land somewhere else (ADR 0035).
 */
export function ComplianceView({
  data,
  initialTab,
  locale,
}: {
  data: ComplianceViewData;
  initialTab: ComplianceTab;
  locale: SupportedLocale;
}) {
  const t = useTranslations("compliance");
  const [tab, setTab] = useState<ComplianceTab>(initialTab);

  function choose(next: string): void {
    setTab(next as ComplianceTab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next);
    url.searchParams.delete("folio");
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div className="space-y-6">
      <div className="sr-only">
        <h2>{t("heading")}</h2>
      </div>
      <p className="text-step--1 text-muted-foreground">{data.propertyName}</p>
      <Tabs className="space-y-4" onValueChange={choose} value={tab}>
        <div className="-mx-1 overflow-x-auto px-1 pb-1">
          <TabsList className="w-max border border-border bg-muted/60 p-1">
            {data.kbs ? (
              <TabsTrigger className="gap-2 text-step--1" value="kbs">
                <Fingerprint
                  aria-hidden="true"
                  className="size-4 max-sm:hidden"
                />
                {t("tabs.kbs")}
              </TabsTrigger>
            ) : null}
            {data.gib ? (
              <TabsTrigger className="gap-2 text-step--1" value="gib">
                <FileText aria-hidden="true" className="size-4 max-sm:hidden" />
                {t("tabs.gib")}
              </TabsTrigger>
            ) : null}
            {data.kvkk ? (
              <TabsTrigger className="gap-2 text-step--1" value="kvkk">
                <Scale aria-hidden="true" className="size-4 max-sm:hidden" />
                {t("tabs.kvkk")}
              </TabsTrigger>
            ) : null}
          </TabsList>
        </div>
        {data.kbs ? (
          <TabsContent value="kbs">
            <KbsTab
              data={data}
              kbs={data.kbs}
              locale={locale}
              propertyId={data.propertyId}
            />
          </TabsContent>
        ) : null}
        {data.gib ? (
          <TabsContent value="gib">
            <GibTab
              data={data}
              gib={data.gib}
              locale={locale}
              propertyId={data.propertyId}
            />
          </TabsContent>
        ) : null}
        {data.kvkk ? (
          <TabsContent value="kvkk">
            <KvkkTab
              data={data}
              kvkk={data.kvkk}
              locale={locale}
              propertyId={data.propertyId}
            />
          </TabsContent>
        ) : null}
      </Tabs>
    </div>
  );
}

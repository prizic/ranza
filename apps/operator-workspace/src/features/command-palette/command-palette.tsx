"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  BedDouble,
  CalendarDays,
  CornerDownRight,
  History,
  Receipt,
  Search,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  isNavGroup,
  type NavEntry,
} from "@ranza/ui";
import { savedViews, type SavedView } from "../../server/saved-views";
import { isSavedViewScreen } from "../../lib/saved-view-screens";
import { withoutLocale } from "../../lib/page-titles";
import { viewHref } from "./view-href";
import {
  forgetRecords,
  recentRecords,
  rememberRecord,
  type RecentRecord,
} from "./recent-records";

const MIN_QUERY = 2;
const DEBOUNCE_MS = 200;
const PER_CATEGORY = 5;

type Category = "guests" | "reservations" | "units" | "folios" | "maintenance";
const CATEGORIES: readonly Category[] = [
  "guests",
  "reservations",
  "units",
  "folios",
  "maintenance",
];
const ICONS: Record<Category, LucideIcon> = {
  guests: Users,
  reservations: CalendarDays,
  units: BedDouble,
  folios: Receipt,
  maintenance: Wrench,
};

interface Hit {
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}
type Results = Record<Category, Hit[]>;
type Phase = "idle" | "searching" | "done" | "failed";

interface Destination {
  href: string;
  label: string;
  icon: LucideIcon;
}

function destinationsOf(entries: readonly NavEntry[]): Destination[] {
  return entries.flatMap((entry) =>
    isNavGroup(entry)
      ? entry.children.map((child) => ({
          href: child.href,
          label: `${entry.label} · ${child.label}`,
          icon: child.icon,
        }))
      : [{ href: entry.href, label: entry.label, icon: entry.icon }],
  );
}

/**
 * The command palette (blueprint 4.6, ADR 0081): Cmd/Ctrl+K from anywhere in
 * the Workspace, one box that jumps to a page, finds a record at the Property
 * in use, or applies a saved view.
 *
 * What it can show is already bounded elsewhere. Pages come from the rail's own
 * entries, which hold only what the viewer may open at this Property; records
 * come from `/api/search`, whose every query carries its permission beside the
 * rows it reads. The palette decides nothing about who may see what and caches
 * nothing beyond the last few records opened, in memory (`recent-records.ts`).
 *
 * The query is sent to the search route and nowhere else: it is never logged,
 * stored or put in an address, because what somebody types here is a guest's
 * name or a phone number.
 */
export function CommandPalette({
  entries,
  locale,
  propertyId,
}: {
  entries: readonly NavEntry[];
  locale: SupportedLocale;
  /** The Property in use; records are searched there and nowhere else. */
  propertyId: string | undefined;
}) {
  const t = useTranslations("palette");
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Results | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [views, setViews] = useState<readonly SavedView[]>([]);
  const [recent, setRecent] = useState<readonly RecentRecord[]>([]);
  const [isMac, setIsMac] = useState(false);
  const latest = useRef(0);

  const screen = withoutLocale(pathname).split("/")[1] ?? "";
  const viewScreen = isSavedViewScreen(screen) ? screen : null;
  const text = query.normalize("NFC").trim();
  const searchable = [...text].length >= MIN_QUERY;

  useEffect(() => {
    setIsMac(/Mac|iPhone|iPad/.test(navigator.platform));
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((current) => !current);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Opening starts from nothing typed, the recent records of this Property and
  // the views saved on the page underneath.
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setResults(null);
    setPhase("idle");
    setRecent(propertyId ? recentRecords(propertyId) : []);
    setViews([]);
    if (!propertyId || !viewScreen) return;
    let current = true;
    savedViews(propertyId, viewScreen)
      .then((found) => {
        if (current) setViews(found);
      })
      .catch((error: unknown) => {
        console.error("palette.views_failed", { screen: viewScreen }, error);
      });
    return () => {
      current = false;
    };
  }, [open, propertyId, viewScreen]);

  useEffect(() => {
    if (!open || !propertyId || !searchable) {
      setResults(null);
      setPhase("idle");
      return;
    }
    const call = ++latest.current;
    const controller = new AbortController();
    setPhase("searching");
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/search?${new URLSearchParams({ property: propertyId, q: text, locale })}`,
          { signal: controller.signal, credentials: "same-origin" },
        );
        if (!response.ok) throw new Error(`search answered ${response.status}`);
        const found = (await response.json()) as Results;
        if (call !== latest.current) return;
        setResults(found);
        setPhase("done");
      } catch (error: unknown) {
        if (controller.signal.aborted || call !== latest.current) return;
        // Never the query: only that the call failed, and with what.
        console.error("palette.search_failed", {
          reason: error instanceof Error ? error.message : "unknown",
        });
        setPhase("failed");
      }
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, propertyId, searchable, text, locale]);

  const go = useCallback(
    (href: string, record?: RecentRecord) => {
      if (record && propertyId) rememberRecord(propertyId, record);
      setOpen(false);
      router.push(href);
    },
    [propertyId, router],
  );

  const destinations = destinationsOf(entries);
  const needle = text.toLocaleLowerCase(locale);
  const shownDestinations = (
    needle === ""
      ? destinations
      : destinations.filter((destination) =>
          destination.label.toLocaleLowerCase(locale).includes(needle),
        )
  ).slice(0, needle === "" ? 12 : PER_CATEGORY);
  const shownViews = views
    .filter((view) => view.name.toLocaleLowerCase(locale).includes(needle))
    .slice(0, PER_CATEGORY);
  const shownRecent =
    needle === ""
      ? recent
      : recent.filter((record) =>
          record.title.toLocaleLowerCase(locale).includes(needle),
        );
  const hitCount = results
    ? CATEGORIES.reduce((sum, category) => sum + results[category].length, 0)
    : 0;
  const nothing =
    searchable &&
    phase === "done" &&
    hitCount === 0 &&
    shownDestinations.length === 0 &&
    shownViews.length === 0;

  return (
    <>
      <Button
        aria-keyshortcuts="Control+K Meta+K"
        aria-label={t("open")}
        className="shrink-0 gap-2 max-lg:w-9 max-lg:px-0"
        onClick={() => setOpen(true)}
        size="sm"
        type="button"
        variant="outline"
      >
        <Search aria-hidden="true" />
        <span className="hidden text-muted-foreground lg:inline">
          {t("openHint")}
        </span>
        <kbd
          className="hidden font-mono text-xs text-muted-foreground lg:inline"
          dir="ltr"
        >
          {isMac ? t("shortcutMac") : t("shortcutOther")}
        </kbd>
      </Button>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent
          className="top-1/4 translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{t("title")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("description")}
          </DialogDescription>
          <Command shouldFilter={false} loop>
            <CommandInput
              onValueChange={setQuery}
              placeholder={t("placeholder")}
              value={query}
            />
            <CommandList className="max-h-96">
              {nothing ? (
                <CommandEmpty>{t("empty", { query: text })}</CommandEmpty>
              ) : null}

              {shownRecent.length > 0 ? (
                <CommandGroup heading={t("categories.recent")}>
                  {shownRecent.map((record) => (
                    <CommandItem
                      key={`recent-${record.id}`}
                      onSelect={() => go(record.href, record)}
                      value={`recent-${record.id}`}
                    >
                      <History aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">
                        {record.title}
                      </span>
                      {record.subtitle ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {record.subtitle}
                        </span>
                      ) : null}
                    </CommandItem>
                  ))}
                  {needle === "" && propertyId ? (
                    <CommandItem
                      onSelect={() => {
                        forgetRecords(propertyId);
                        setRecent([]);
                      }}
                      value="recent-clear"
                    >
                      <span className="text-xs text-muted-foreground">
                        {t("recent.clear")}
                      </span>
                    </CommandItem>
                  ) : null}
                </CommandGroup>
              ) : null}

              {shownViews.length > 0 && propertyId && viewScreen ? (
                <CommandGroup heading={t("categories.views")}>
                  {shownViews.map((view) => (
                    <CommandItem
                      key={`view-${view.id}`}
                      onSelect={() =>
                        go(
                          viewHref(
                            locale,
                            viewScreen,
                            propertyId,
                            view.filters,
                          ),
                        )
                      }
                      value={`view-${view.id}`}
                    >
                      <CornerDownRight aria-hidden="true" />
                      <span className="min-w-0 flex-1 truncate">
                        {view.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {view.mine ? t("views.mine") : t("views.shared")}
                      </span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              ) : null}

              {shownDestinations.length > 0 ? (
                <CommandGroup heading={t("categories.navigation")}>
                  {shownDestinations.map((destination) => {
                    const Icon = destination.icon;
                    return (
                      <CommandItem
                        key={`go-${destination.href}`}
                        onSelect={() => go(destination.href)}
                        value={`go-${destination.href}`}
                      >
                        <Icon aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate">
                          {destination.label}
                        </span>
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ) : null}

              {results
                ? CATEGORIES.map((category) => {
                    const hits = results[category].slice(0, PER_CATEGORY);
                    if (hits.length === 0) return null;
                    const Icon = ICONS[category];
                    return (
                      <CommandGroup
                        heading={t(`categories.${category}`)}
                        key={category}
                      >
                        {hits.map((hit) => (
                          <CommandItem
                            key={`${category}-${hit.id}`}
                            onSelect={() => go(hit.href, { ...hit, category })}
                            value={`${category}-${hit.id}`}
                          >
                            <Icon aria-hidden="true" />
                            <span className="min-w-0 flex-1 truncate">
                              {hit.title}
                            </span>
                            {hit.subtitle ? (
                              <span className="truncate text-xs text-muted-foreground">
                                {hit.subtitle}
                              </span>
                            ) : null}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    );
                  })
                : null}
            </CommandList>
            <div
              aria-live="polite"
              className="flex items-center justify-between gap-3 border-t px-4 py-2 text-xs text-muted-foreground"
              role="status"
            >
              <span>
                {!propertyId
                  ? t("noProperty")
                  : phase === "searching"
                    ? t("searching")
                    : phase === "failed"
                      ? t("failed")
                      : text !== "" && !searchable
                        ? t("typeMore", { min: MIN_QUERY })
                        : t("keysHint")}
              </span>
            </div>
          </Command>
        </DialogContent>
      </Dialog>
    </>
  );
}

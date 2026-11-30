"use client";

import { useState, useTransition } from "react";
import { Bookmark, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import type { SupportedLocale } from "@ranza/i18n";
import {
  Button,
  Checkbox,
  Field,
  FormError,
  Input,
  Label,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@ranza/ui";
import type { SavedViewScreen } from "../../lib/saved-view-screens";
import {
  archiveView,
  saveView,
  type SavedView,
  type SavedViewFilters,
  type SavedViewOutcome,
} from "../../server/saved-views";
import { viewHref } from "./view-href";

const IDLE: SavedViewOutcome = { status: "idle" };

/** The query keys each list is narrowed by, which is what a view keeps. */
export const VIEW_FILTER_KEYS: Record<SavedViewScreen, readonly string[]> = {
  reservations: ["tab"],
  guests: ["q", "status"],
  finance: ["show"],
};

/**
 * Saved views on a list (blueprint 4.6, ADR 0081): the filters in the address
 * kept under a name, for the person or for colleagues at the Property.
 *
 * It stores the question and never the rows, so a shared view shows a colleague
 * only what they may already read. Applying one is following a link, so the
 * view is also a bookmark and the Back button undoes it. Removing hides it from
 * every list; nothing is deleted.
 */
export function SavedViewsBar({
  locale,
  propertyId,
  screen,
  views,
}: {
  locale: SupportedLocale;
  propertyId: string;
  screen: SavedViewScreen;
  views: readonly SavedView[];
}) {
  const t = useTranslations("palette.views");
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [shared, setShared] = useState(false);
  const [outcome, setOutcome] = useState<SavedViewOutcome>(IDLE);
  const [pending, startWorking] = useTransition();

  const current: SavedViewFilters = {};
  for (const key of VIEW_FILTER_KEYS[screen]) {
    const value = search.get(key);
    if (value) current[key] = value;
  }
  const hasFilters = Object.keys(current).length > 0;
  const isApplied = (view: SavedView) => {
    const keys = Object.keys(view.filters);
    return (
      keys.length === Object.keys(current).length &&
      keys.every((key) => String(view.filters[key]) === current[key])
    );
  };

  function post(
    action: (
      previous: SavedViewOutcome,
      form: FormData,
    ) => Promise<SavedViewOutcome>,
    fields: Record<string, string>,
    done?: (answer: SavedViewOutcome) => void,
  ) {
    const data = new FormData();
    data.set("locale", locale);
    data.set("propertyId", propertyId);
    data.set("screen", screen);
    for (const [key, value] of Object.entries(fields)) data.set(key, value);
    startWorking(async () => {
      const answer = await action(IDLE, data);
      startWorking(() => {
        setOutcome(answer);
        done?.(answer);
        if (answer.status === "saved" || answer.status === "archived") {
          router.refresh();
        }
      });
    });
  }

  function save() {
    post(
      saveView,
      { name, shared: String(shared), filters: JSON.stringify(current) },
      (answer) => {
        if (answer.status === "saved") {
          setName("");
          setShared(false);
          setOpen(false);
        }
      },
    );
  }

  if (views.length === 0 && !hasFilters) {
    return <p className="text-step--1 text-muted-foreground">{t("none")}</p>;
  }

  return (
    <div
      aria-label={t("title")}
      className="flex flex-wrap items-center gap-2"
      role="group"
    >
      {views.map((view) => (
        <span className="inline-flex items-center" key={view.id}>
          <Button
            aria-label={t("apply", { name: view.name })}
            aria-pressed={isApplied(view)}
            className={view.mine ? "rounded-e-none" : undefined}
            onClick={() =>
              router.push(viewHref(locale, screen, propertyId, view.filters))
            }
            size="sm"
            type="button"
            variant={isApplied(view) ? "default" : "outline"}
          >
            {view.name}
          </Button>
          {view.mine ? (
            <Button
              aria-label={t("archive", { name: view.name })}
              className="rounded-s-none border-s-0"
              disabled={pending}
              onClick={() => post(archiveView, { viewId: view.id })}
              size="sm"
              type="button"
              variant="outline"
            >
              <X aria-hidden="true" />
            </Button>
          ) : null}
        </span>
      ))}

      <Popover onOpenChange={setOpen} open={open}>
        <PopoverTrigger asChild>
          <Button
            disabled={!hasFilters}
            size="sm"
            title={hasFilters ? undefined : t("nothingToSave")}
            type="button"
            variant="ghost"
          >
            <Bookmark aria-hidden="true" />
            {t("saveCurrent")}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-80 gap-4">
          <form
            className="grid gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (name.trim() !== "" && !pending) save();
            }}
          >
            <Field
              hint={t("nameHint")}
              htmlFor="saved-view-name"
              label={t("name")}
            >
              <Input
                autoComplete="off"
                id="saved-view-name"
                maxLength={60}
                onChange={(event) => {
                  setName(event.target.value);
                  setOutcome(IDLE);
                }}
                value={name}
              />
            </Field>
            <div className="flex items-center gap-2">
              <Checkbox
                checked={shared}
                id="saved-view-shared"
                onCheckedChange={(next) => setShared(next === true)}
              />
              <Label htmlFor="saved-view-shared">{t("share")}</Label>
            </div>
            <Button disabled={name.trim() === "" || pending} type="submit">
              {pending ? t("saving") : t("save")}
            </Button>
            <ViewOutcome outcome={outcome} />
          </form>
        </PopoverContent>
      </Popover>

      <div aria-live="polite" className="text-step--1">
        {outcome.status === "saved" ? (
          <span className="text-success">{t("saved")}</span>
        ) : outcome.status === "archived" ? (
          <span className="text-success">{t("archived")}</span>
        ) : null}
        {!open &&
        outcome.status !== "saved" &&
        outcome.status !== "archived" ? (
          <ViewOutcome outcome={outcome} />
        ) : null}
      </div>
    </div>
  );
}

function ViewOutcome({ outcome }: { outcome: SavedViewOutcome }) {
  const t = useTranslations("palette.views");
  switch (outcome.status) {
    case "duplicate":
      return <FormError>{t("duplicate")}</FormError>;
    case "invalid":
      return <FormError>{t("invalid")}</FormError>;
    case "refused":
      return <FormError>{t("refused")}</FormError>;
    case "signedOut":
      return <FormError>{t("signedOut")}</FormError>;
    case "error":
      return <FormError>{t("error")}</FormError>;
    default:
      return null;
  }
}

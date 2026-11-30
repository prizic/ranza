"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type {
  DuplicateCandidate,
  GuestDirectoryPage,
  GuestDirectoryStatus,
} from "@ranza/guests";
import { localizeHref, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  CancelButton,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogActions,
  PageHeader,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  dialogFrameClassName,
  fieldClassName,
  Input,
} from "@ranza/ui";
import type { GuestAccess } from "../../../server/guest-360";
import { MergeContent } from "./merge-content";

const STATUSES: readonly GuestDirectoryStatus[] = [
  "all",
  "active",
  "legal_hold",
  "anonymized",
];

export interface GuestDirectoryViewProps {
  access: GuestAccess;
  duplicates: readonly DuplicateCandidate[];
  locale: SupportedLocale;
  page: GuestDirectoryPage;
  propertyId: string;
  status: GuestDirectoryStatus;
  text: string;
}

export function GuestDirectoryView({
  access,
  duplicates,
  locale,
  page,
  propertyId,
  status,
  text,
}: GuestDirectoryViewProps) {
  const t = useTranslations("guests");
  const profileHref = (guestId: string) =>
    `${localizeHref(locale, `guests/${guestId}`)}?property=${propertyId}`;
  const filtered = text !== "" || status !== "all";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader>
        {/* h2: the page bar already sets this route's one h1. */}
        <h2 className="max-w-prose text-step-0 text-muted-foreground">
          {t("subheading")}
        </h2>
      </PageHeader>

      {access.mayMerge && duplicates.length > 0 ? (
        <DuplicatesBanner candidates={duplicates} locale={locale} />
      ) : null}

      <form
        className="flex flex-wrap items-end gap-3"
        method="get"
        role="search"
      >
        <input name="property" type="hidden" value={propertyId} />
        <label className="grid gap-1.5 text-step--1">
          <span className="font-medium">{t("directory.searchLabel")}</span>
          <Input
            className={`${fieldClassName} w-72 max-w-full`}
            defaultValue={text}
            maxLength={120}
            name="q"
            placeholder={t("directory.searchPlaceholder")}
            type="search"
          />
        </label>
        <label className="grid gap-1.5 text-step--1">
          <span className="font-medium">{t("directory.statusLabel")}</span>
          <select
            className={`${fieldClassName} h-10 rounded-md border bg-background px-3`}
            defaultValue={status}
            name="status"
          >
            {STATUSES.map((value) => (
              <option key={value} value={value}>
                {t(`directory.statuses.${value}`)}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit">{t("directory.apply")}</Button>
        {filtered ? (
          <Button asChild variant="ghost">
            <Link
              href={`${localizeHref(locale, "guests")}?property=${propertyId}`}
            >
              {t("directory.clear")}
            </Link>
          </Button>
        ) : null}
      </form>

      <p className="m-0 text-step--1 text-muted-foreground" role="status">
        {t("directory.count", { count: page.total })}
        {page.total > page.entries.length
          ? ` · ${t("directory.capped", { shown: page.entries.length, total: page.total })}`
          : ""}
      </p>

      {page.entries.length === 0 ? (
        <p className="m-0 rounded-lg border px-4 py-8 text-center text-muted-foreground">
          {filtered ? t("directory.empty") : t("directory.emptyAll")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">
                  {t("directory.columns.name")}
                </TableHead>
                <TableHead className="text-start">
                  {t("directory.columns.contact")}
                </TableHead>
                <TableHead className="text-end">
                  {t("directory.columns.bookings")}
                </TableHead>
                <TableHead className="text-start">
                  {t("directory.columns.standing")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {page.entries.map((entry) => (
                <TableRow key={entry.guestId}>
                  <TableCell className="font-medium">
                    <Link
                      aria-label={t("directory.open", { name: entry.fullName })}
                      className="underline-offset-4 hover:underline"
                      href={profileHref(entry.guestId)}
                    >
                      {entry.fullName}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    <ContactLine
                      email={entry.email}
                      phone={entry.phone}
                      none={t("profile.fields.none")}
                    />
                  </TableCell>
                  <TableCell className="text-end tabular-nums">
                    {entry.reservationCount}
                  </TableCell>
                  <TableCell>
                    {entry.anonymized
                      ? t("directory.standing.anonymized")
                      : entry.legalHold
                        ? t("directory.standing.legalHold")
                        : t("directory.standing.active")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/**
 * The strip that says there are pairs to review, and the dialog that reviews
 * them. One dialog whose content is either the list or one pair's merge, so no
 * dialog opens over another.
 */
function DuplicatesBanner({
  candidates,
  locale,
}: {
  candidates: readonly DuplicateCandidate[];
  locale: SupportedLocale;
}) {
  const t = useTranslations("guests");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [merging, setMerging] = useState<DuplicateCandidate | null>(null);

  const finished = useCallback(() => {
    setMerging(null);
    setOpen(false);
    router.refresh();
  }, [router]);

  return (
    <>
      <div
        className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted/40 px-4 py-3 text-step--1"
        role="status"
      >
        <span>{t("duplicates.banner", { count: candidates.length })}</span>
        <Button onClick={() => setOpen(true)} size="sm" variant="outline">
          {t("duplicates.review")}
        </Button>
      </div>
      <Dialog
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setMerging(null);
        }}
        open={open}
      >
        <DialogContent className={dialogFrameClassName("large")}>
          {merging ? (
            <MergeContent
              candidate={merging}
              locale={locale}
              onBack={() => setMerging(null)}
              onDone={finished}
            />
          ) : (
            <div className="grid">
              <DialogMasthead
                art="/illustrations/dialogs/move-guest.svg"
                eyebrow={t("duplicates.title")}
                heading={t("duplicates.title")}
              />
              <DialogBody>
                <DialogDescription className="m-0 py-5 text-sm">
                  {t("duplicates.intro")}
                </DialogDescription>
                <ul className="m-0 grid list-none gap-3 p-0">
                  {candidates.map((candidate) => (
                    <li
                      className="grid gap-2 rounded-2xl border p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-center"
                      key={`${candidate.first.guestId}-${candidate.second.guestId}`}
                    >
                      <Side side={candidate.first} />
                      <Side side={candidate.second} />
                      <div className="grid gap-2 justify-items-start">
                        <span className="text-step--1 text-muted-foreground">
                          {candidate.reasons
                            .map((reason) => t(`duplicates.reasons.${reason}`))
                            .join(", ")}
                        </span>
                        <Button
                          onClick={() => setMerging(candidate)}
                          size="sm"
                          type="button"
                        >
                          {t("duplicates.compare")}
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </DialogBody>
              <DialogActions hint={null}>
                <CancelButton onClick={() => setOpen(false)} type="button">
                  {t("duplicates.close")}
                </CancelButton>
              </DialogActions>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function Side({ side }: { side: DuplicateCandidate["first"] }) {
  const t = useTranslations("guests");
  return (
    <div className="grid gap-0.5 text-sm">
      <span className="font-medium">{side.fullName}</span>
      <span className="text-muted-foreground">
        <ContactLine
          email={side.email}
          phone={side.phone}
          none={t("profile.fields.none")}
        />
      </span>
      <span className="text-muted-foreground">
        {t("duplicates.bookings", { count: side.reservationCount })}
      </span>
    </div>
  );
}

/**
 * An address and a telephone number are left-to-right whatever the page's
 * direction: isolated, so Arabic does not reorder their digits.
 */
function ContactLine({
  email,
  phone,
  none,
}: {
  email: string | null;
  phone: string | null;
  none: string;
}) {
  if (!email && !phone) return none;
  return (
    <>
      {email ? <bdi dir="ltr">{email}</bdi> : null}
      {email && phone ? " · " : null}
      {phone ? <bdi dir="ltr">{phone}</bdi> : null}
    </>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type {
  GuestHistory,
  GuestNote,
  GuestPrivacy,
  GuestProfile,
} from "@ranza/guests";
import {
  formatDate,
  formatMoney,
  localizeHref,
  type SupportedLocale,
} from "@ranza/i18n";
import {
  Button,
  DialogFacts,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@ranza/ui";
import type { GuestAccess } from "../../../server/guest-360";
import { GuestParticularsFacts } from "../../front-office/components/guest-particulars-facts";
import { EditProfileDialog } from "./edit-profile-dialog";
import { NotesPanel } from "./notes-panel";
import { PrivacyPanel } from "./privacy-panel";

export interface GuestProfileViewProps {
  access: GuestAccess;
  /** The consent log for this Guest, when the viewer may open the CRM screen. */
  consentLogHref: string | null;
  history: GuestHistory;
  locale: SupportedLocale;
  notes: readonly GuestNote[];
  privacy: GuestPrivacy | null;
  profile: GuestProfile;
  propertyId: string;
  timeZone: string;
}

/**
 * One Guest, read as a whole (blueprint 18.7, ADR 0071).
 *
 * Every panel is what the database let the viewer read: Folios only for who
 * manages them, the privacy tab only for who manages privacy, notes by role.
 * A section a role may not read is not drawn rather than drawn empty, because
 * an empty list would say there is nothing there.
 */
export function GuestProfileView({
  access,
  consentLogHref,
  history,
  locale,
  notes,
  privacy,
  profile,
  propertyId,
  timeZone,
}: GuestProfileViewProps) {
  const t = useTranslations("guests");
  const [editing, setEditing] = useState(false);
  const retired =
    profile.anonymizedAt !== null || profile.mergedIntoGuestId !== null;
  const day = (value: string) =>
    formatDate(new Date(`${value}T00:00:00Z`), locale, { timeZone: "UTC" });
  const latestBooking = history.bookings[0];

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="m-0 text-step-2 font-semibold" dir="auto">
            {profile.fullName}
          </h2>
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("profile.fields.since", {
              date: formatDate(new Date(profile.createdAt), locale, {
                timeZone: "UTC",
              }),
            })}
          </p>
        </div>
        {access.mayEdit && !retired ? (
          <Button onClick={() => setEditing(true)} variant="outline">
            {t("profile.edit")}
          </Button>
        ) : null}
      </header>

      {profile.legalHold ? (
        <p className="m-0 rounded-lg border px-4 py-3 text-sm" role="note">
          {t("profile.standing.legalHold")}
        </p>
      ) : null}
      {profile.anonymizedAt ? (
        <p className="m-0 rounded-lg border px-4 py-3 text-sm" role="note">
          {t("profile.standing.anonymized")}
        </p>
      ) : null}
      {profile.mergedIntoGuestId ? (
        <p className="m-0 rounded-lg border px-4 py-3 text-sm" role="note">
          {t("profile.standing.merged")}{" "}
          <Link
            className="font-medium underline underline-offset-4"
            href={`${localizeHref(locale, `guests/${profile.mergedIntoGuestId}`)}?property=${propertyId}`}
          >
            →
          </Link>
        </p>
      ) : null}

      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">
            {t("profile.tabs.overview")}
          </TabsTrigger>
          <TabsTrigger value="history">{t("profile.tabs.history")}</TabsTrigger>
          {history.folios ? (
            <TabsTrigger value="folios">{t("profile.tabs.folios")}</TabsTrigger>
          ) : null}
          <TabsTrigger value="requests">
            {t("profile.tabs.requests")}
          </TabsTrigger>
          <TabsTrigger value="notes">{t("profile.tabs.notes")}</TabsTrigger>
          {privacy ? (
            <TabsTrigger value="privacy">
              {t("profile.tabs.privacy")}
            </TabsTrigger>
          ) : null}
        </TabsList>

        <TabsContent className="grid gap-6 pt-4" value="overview">
          <DialogFacts
            rows={[
              [
                t("profile.fields.email"),
                profile.email ? (
                  <bdi dir="ltr">{profile.email}</bdi>
                ) : (
                  t("profile.fields.none")
                ),
              ],
              [
                t("profile.fields.phone"),
                profile.phone ? (
                  <bdi dir="ltr">{profile.phone}</bdi>
                ) : (
                  t("profile.fields.none")
                ),
              ],
              [
                t("profile.fields.gender"),
                profile.gender
                  ? t(`profile.fields.genders.${profile.gender}`)
                  : t("profile.fields.none"),
              ],
              [
                t("profile.fields.accessibility"),
                profile.accessibilityNotes ?? t("profile.fields.none"),
              ],
              [
                t("profile.fields.marketing"),
                profile.marketingConsent
                  ? t("profile.fields.yes")
                  : t("profile.fields.no"),
              ],
              ...Object.entries(profile.preferences ?? {}).map(
                ([key, value]) => [key, value] as const,
              ),
            ]}
          />
          {latestBooking && !retired ? (
            <section className="grid gap-2">
              <h3 className="m-0 text-step-0 font-medium">
                {t("profile.particulars")}
              </h3>
              <GuestParticularsFacts
                locale={locale}
                reservationId={latestBooking.reservationId}
              />
            </section>
          ) : null}
        </TabsContent>

        <TabsContent className="pt-4" value="history">
          {history.bookings.length === 0 ? (
            <p className="m-0 text-muted-foreground">{t("history.empty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">
                      {t("history.columns.reference")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("history.columns.property")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("history.columns.unit")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("history.columns.dates")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("history.columns.party")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("history.columns.status")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.bookings.map((booking) => (
                    <TableRow key={booking.reservationId}>
                      <TableCell className="font-medium">
                        <Link
                          className="underline-offset-4 hover:underline"
                          href={`${localizeHref(locale, "reservations")}?property=${booking.propertyId}&record=${booking.reservationId}`}
                          title={t("history.open")}
                        >
                          {booking.reference}
                        </Link>
                        {booking.groupCode ? (
                          <span className="block font-mono text-xs tracking-wider text-muted-foreground">
                            {t("history.group", { code: booking.groupCode })}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell>{booking.propertyName}</TableCell>
                      <TableCell>{booking.unitName}</TableCell>
                      <TableCell>
                        {day(booking.startsOn)}
                        {booking.endsOn ? ` → ${day(booking.endsOn)}` : ""}
                      </TableCell>
                      <TableCell>
                        {t("history.party", {
                          adults: booking.adults,
                          children: booking.children,
                        })}
                      </TableCell>
                      <TableCell>
                        {t(`history.statuses.${booking.status as "confirmed"}`)}
                        {booking.stayStatus === "in_house" ||
                        booking.stayStatus === "departed"
                          ? ` · ${t(`history.stay.${booking.stayStatus}`)}`
                          : ""}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        {history.folios ? (
          <TabsContent className="grid gap-3 pt-4" value="folios">
            {history.folios.length === 0 ? (
              <p className="m-0 text-muted-foreground">{t("folios.empty")}</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-start">
                        {t("folios.columns.reference")}
                      </TableHead>
                      <TableHead className="text-start">
                        {t("folios.columns.property")}
                      </TableHead>
                      <TableHead className="text-start">
                        {t("folios.columns.status")}
                      </TableHead>
                      <TableHead className="text-end">
                        {t("folios.columns.balance")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {history.folios.map((folio) => (
                      <TableRow key={folio.folioId}>
                        <TableCell className="font-medium">
                          {folio.reference}
                        </TableCell>
                        <TableCell>{folio.propertyName}</TableCell>
                        <TableCell>
                          {t(`folios.statuses.${folio.status as "open"}`)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">
                          {formatMoney(
                            folio.balanceMinor,
                            folio.currency,
                            locale,
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            <p className="m-0 text-step--1 text-muted-foreground">
              {t("folios.note")}
            </p>
          </TabsContent>
        ) : null}

        <TabsContent className="pt-4" value="requests">
          {history.serviceRequests.length === 0 ? (
            <p className="m-0 text-muted-foreground">{t("requests.empty")}</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">
                      {t("requests.columns.number")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("requests.columns.title")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("requests.columns.status")}
                    </TableHead>
                    <TableHead className="text-start">
                      {t("requests.columns.reported")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {history.serviceRequests.map((request) => (
                    <TableRow key={request.requestId}>
                      <TableCell className="tabular-nums">
                        #{request.number}
                      </TableCell>
                      <TableCell dir="auto">{request.title}</TableCell>
                      <TableCell>
                        {t(`requests.statuses.${request.status as "new"}`)}
                      </TableCell>
                      <TableCell>
                        {formatDate(new Date(request.reportedAt), locale, {
                          timeZone,
                        })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </TabsContent>

        <TabsContent className="pt-4" value="notes">
          <NotesPanel
            guestId={profile.guestId}
            locale={locale}
            notes={notes}
            propertyId={propertyId}
            timeZone={timeZone}
            visibilities={access.noteVisibilities}
            writable={!retired}
          />
        </TabsContent>

        {privacy ? (
          <TabsContent className="pt-4" value="privacy">
            <PrivacyPanel
              consentLogHref={consentLogHref}
              guestId={profile.guestId}
              history={history}
              locale={locale}
              privacy={privacy}
            />
          </TabsContent>
        ) : null}
      </Tabs>

      {access.mayEdit && !retired ? (
        <EditProfileDialog
          locale={locale}
          onOpenChange={setEditing}
          open={editing}
          profile={profile}
        />
      ) : null}
    </div>
  );
}

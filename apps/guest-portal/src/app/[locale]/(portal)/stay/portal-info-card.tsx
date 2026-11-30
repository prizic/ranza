import { ChevronDown, Phone, Wifi } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { PortalInfo } from "@ranza/stays";
import { CopyButton } from "./copy-button";

/**
 * A number a phone can dial: digits and a leading plus, whatever the desk typed
 * between them. Nothing dialable left means the text is shown and not linked.
 */
function dialable(phone: string): string {
  return phone.replace(/[^\d+]/g, "");
}

function PhoneRow({ label, number }: { label: string; number: string }) {
  const dial = dialable(number);
  const body = (
    <span dir="ltr" className="tabular-nums">
      {number}
    </span>
  );
  return (
    <div className="grid gap-0.5">
      <dt className="text-step--1 text-muted-foreground">{label}</dt>
      <dd className="m-0 text-step-1">
        {dial === "" ? (
          body
        ) : (
          <a
            className="inline-flex min-h-11 items-center gap-2 underline-offset-4 hover:underline focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            href={`tel:${dial}`}
          >
            <Phone aria-hidden="true" className="size-4 shrink-0" />
            {body}
          </a>
        )}
      </dd>
    </div>
  );
}

/** A field the Property left empty is absent, whether stored as null or as nothing. */
function present(value: string | null): string | null {
  return value !== null && value.trim() !== "" ? value : null;
}

function presentFacts(info: PortalInfo): PortalInfo {
  return {
    wifiSsid: present(info.wifiSsid),
    wifiPassword: present(info.wifiPassword),
    frontDeskPhone: present(info.frontDeskPhone),
    emergencyPhone: present(info.emergencyPhone),
    checkInInstructions: present(info.checkInInstructions),
    houseRules: present(info.houseRules),
  };
}

/** Text the desk wrote, shown as written: its line breaks are the structure. */
function Prose({
  children,
  open,
  title,
}: {
  children: string;
  open: boolean;
  title: string;
}) {
  return (
    <details className="group border-t border-border" open={open}>
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 text-step-0 font-medium focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden="true"
          className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
        />
      </summary>
      <p className="pb-4 text-step-0 leading-relaxed whitespace-pre-line">
        {children}
      </p>
    </details>
  );
}

/**
 * What the Property tells its Residents: the Wi-Fi to join, who to call, how
 * arriving works and the house rules.
 *
 * A field the Property did not fill is left out, and the whole card is left out
 * when nothing is filled — never an empty heading. The check-in instructions
 * open on their own before arrival, when they are what the Resident came to
 * read; the rules stay folded, because they are long and read once.
 *
 * The Wi-Fi password is shown, selectable and copyable, because it is typed
 * into a second device: it is the Property's to give this Resident, and the
 * database already refused anyone it is not for.
 */
export async function PortalInfoCard({
  arriving,
  info,
}: {
  arriving: boolean;
  info: PortalInfo;
}) {
  const t = await getTranslations();
  const facts = presentFacts(info);
  const wifi = facts.wifiSsid !== null || facts.wifiPassword !== null;
  const phones = facts.frontDeskPhone !== null || facts.emergencyPhone !== null;
  const hasAnything =
    wifi ||
    phones ||
    facts.checkInInstructions !== null ||
    facts.houseRules !== null;
  if (!hasAnything) return null;

  return (
    <section
      aria-labelledby="portal-info-heading"
      className="mt-10 rounded-2xl border border-border bg-card p-6"
      data-testid="stay-info"
    >
      <h2
        className="flex items-center gap-2 text-step-1 font-normal"
        id="portal-info-heading"
      >
        <Wifi aria-hidden="true" className="size-5 text-muted-foreground" />
        {t("info.heading")}
      </h2>

      {wifi || phones ? (
        <dl className="m-0 mt-5 grid gap-6">
          {facts.wifiSsid !== null ? (
            <div className="grid gap-0.5">
              <dt className="text-step--1 text-muted-foreground">
                {t("info.wifiName")}
              </dt>
              <dd
                className="m-0 text-step-1 font-mono break-all select-all"
                dir="ltr"
              >
                {facts.wifiSsid}
              </dd>
            </div>
          ) : null}
          {facts.wifiPassword !== null ? (
            <div className="grid gap-2">
              <div className="grid gap-0.5">
                <dt className="text-step--1 text-muted-foreground">
                  {t("info.wifiPassword")}
                </dt>
                <dd
                  className="m-0 text-step-1 font-mono break-all select-all"
                  dir="ltr"
                  data-testid="stay-wifi-password"
                >
                  {facts.wifiPassword}
                </dd>
              </div>
              <CopyButton
                copiedLabel={t("info.copied")}
                failedLabel={t("info.copyFailed")}
                label={t("info.copy")}
                value={facts.wifiPassword}
              />
            </div>
          ) : null}
          {facts.frontDeskPhone !== null ? (
            <PhoneRow
              label={t("info.frontDesk")}
              number={facts.frontDeskPhone}
            />
          ) : null}
          {facts.emergencyPhone !== null ? (
            <PhoneRow
              label={t("info.emergency")}
              number={facts.emergencyPhone}
            />
          ) : null}
        </dl>
      ) : null}

      {facts.checkInInstructions !== null || facts.houseRules !== null ? (
        <div className="mt-5">
          {facts.checkInInstructions !== null ? (
            <Prose open={arriving} title={t("info.checkIn")}>
              {facts.checkInInstructions}
            </Prose>
          ) : null}
          {facts.houseRules !== null ? (
            <Prose open={false} title={t("info.houseRules")}>
              {facts.houseRules}
            </Prose>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

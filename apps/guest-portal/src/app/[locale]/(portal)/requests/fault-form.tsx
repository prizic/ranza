"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Button, FormError, Input, Label, Textarea } from "@ranza/ui";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { reportFault } from "../../../../server/self-service-actions";
import { FIELD, LABEL, SUBMIT } from "../../form-classes";

/**
 * Report something broken. The title is required; where it is and the details
 * are not, but where is asked for by name, because a technician who is told
 * "the tap" has to ask which one. What was typed stays when the desk refuses it.
 */
export function FaultForm({
  detailsMax,
  locale,
  placeMax,
  stayId,
  titleMax,
  titleMin,
}: {
  detailsMax: number;
  locale: string;
  placeMax: number;
  stayId: string;
  titleMax: number;
  titleMin: number;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("fault.reported");
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [details, setDetails] = useState("");

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    run(
      () =>
        reportFault(locale, stayId, {
          title,
          location: location.trim() === "" ? null : location,
          details: details.trim() === "" ? null : details,
        }),
      () => {
        setTitle("");
        setLocation("");
        setDetails("");
      },
    );
  }

  return (
    <form className="grid max-w-xl gap-5" onSubmit={submit}>
      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="fault-title">
          {t("requests.faults.titleLabel")}
        </Label>
        <Input
          aria-describedby="fault-title-hint"
          autoComplete="off"
          className={FIELD}
          id="fault-title"
          maxLength={titleMax}
          minLength={titleMin}
          name="title"
          onChange={(event) => setTitle(event.target.value)}
          required
          value={title}
        />
        <p className="text-step--1 text-muted-foreground" id="fault-title-hint">
          {t("requests.faults.titleHint")}
        </p>
      </div>

      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="fault-location">
          {t("requests.faults.locationLabel")}{" "}
          <span className="font-normal text-muted-foreground">
            ({t("requests.optional")})
          </span>
        </Label>
        <Input
          aria-describedby="fault-location-hint"
          autoComplete="off"
          className={FIELD}
          id="fault-location"
          maxLength={placeMax}
          name="location"
          onChange={(event) => setLocation(event.target.value)}
          value={location}
        />
        <p
          className="text-step--1 text-muted-foreground"
          id="fault-location-hint"
        >
          {t("requests.faults.locationHint")}
        </p>
      </div>

      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="fault-details">
          {t("requests.faults.detailsLabel")}{" "}
          <span className="font-normal text-muted-foreground">
            ({t("requests.optional")})
          </span>
        </Label>
        <Textarea
          className="min-h-24 rounded-md bg-card px-4 py-3 text-base shadow-none md:text-[15px]"
          id="fault-details"
          maxLength={detailsMax}
          name="details"
          onChange={(event) => setDetails(event.target.value)}
          value={details}
        />
      </div>

      <Button className={SUBMIT} disabled={pending} type="submit">
        {pending
          ? t("requests.faults.submitting")
          : t("requests.faults.submit")}
      </Button>

      <div aria-live="polite" role="status">
        {outcome?.status === "done" ? (
          <p className="text-step-0 font-medium">
            {t("requests.faults.sent", { number: outcome.number ?? 0 })}
          </p>
        ) : null}
      </div>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </form>
  );
}

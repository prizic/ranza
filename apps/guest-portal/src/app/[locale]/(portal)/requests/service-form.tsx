"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import {
  Button,
  ChoiceGroup,
  FormError,
  Input,
  Label,
  Textarea,
} from "@ranza/ui";
import type { ServiceCategory } from "@ranza/stays";
import { usePortalAction } from "../../../../lib/use-portal-action";
import { askForService } from "../../../../server/self-service-actions";
import { FIELD, LABEL, SUBMIT } from "../../form-classes";

/**
 * Ask the front desk for something. The kind of thing is one tap, because it
 * is five words and a dropdown would hide four of them; the first, housekeeping,
 * is chosen already, since it is what most requests are. Only the title is
 * required. What was typed stays when the desk refuses it, and is cleared only
 * when it was taken.
 */
export function ServiceForm({
  categories,
  detailsMax,
  locale,
  stayId,
  titleMax,
  titleMin,
}: {
  categories: readonly ServiceCategory[];
  detailsMax: number;
  locale: string;
  stayId: string;
  titleMax: number;
  titleMin: number;
}) {
  const t = useTranslations();
  const { outcome, pending, run } = usePortalAction("service_request.created");
  const [category, setCategory] = useState<ServiceCategory>(
    categories[0] ?? "other",
  );
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    run(
      () =>
        askForService(locale, stayId, {
          category,
          title,
          details: details.trim() === "" ? null : details,
        }),
      () => {
        setTitle("");
        setDetails("");
      },
    );
  }

  return (
    <form className="grid max-w-xl gap-5" onSubmit={submit}>
      <div className="grid gap-2">
        <span className={LABEL} id="service-category-label">
          {t("requests.services.categoryLabel")}
        </span>
        <ChoiceGroup
          labelledBy="service-category-label"
          name="category"
          onChange={(next) => setCategory(next as ServiceCategory)}
          options={categories.map((value) => ({
            value,
            label: t(`requests.services.category.${value}`),
          }))}
          value={category}
        />
      </div>

      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="service-title">
          {t("requests.services.titleLabel")}
        </Label>
        <Input
          aria-describedby="service-title-hint"
          autoComplete="off"
          className={FIELD}
          id="service-title"
          maxLength={titleMax}
          minLength={titleMin}
          name="title"
          onChange={(event) => setTitle(event.target.value)}
          required
          value={title}
        />
        <p
          className="text-step--1 text-muted-foreground"
          id="service-title-hint"
        >
          {t("requests.services.titleHint")}
        </p>
      </div>

      <div className="grid gap-2">
        <Label className={LABEL} htmlFor="service-details">
          {t("requests.services.detailsLabel")}{" "}
          <span className="font-normal text-muted-foreground">
            ({t("requests.optional")})
          </span>
        </Label>
        <Textarea
          className="min-h-24 rounded-md bg-card px-4 py-3 text-base shadow-none md:text-[15px]"
          id="service-details"
          maxLength={detailsMax}
          name="details"
          onChange={(event) => setDetails(event.target.value)}
          value={details}
        />
      </div>

      <Button className={SUBMIT} disabled={pending} type="submit">
        {pending
          ? t("requests.services.submitting")
          : t("requests.services.submit")}
      </Button>

      <div aria-live="polite" role="status">
        {outcome?.status === "done" ? (
          <p className="text-step-0 font-medium">
            {t("requests.services.sent", { number: outcome.number ?? 0 })}
          </p>
        ) : null}
      </div>
      {outcome && outcome.status !== "done" ? (
        <FormError>{t(`failure.${outcome.status}`)}</FormError>
      ) : null}
    </form>
  );
}

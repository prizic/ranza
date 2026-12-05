"use client";

import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  ArrowButton,
  Button,
  CancelButton,
  Combobox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogMasthead,
  DialogSection,
  DialogTrigger,
  FormError,
  Input,
  TickRow,
  dialogFrameClassName,
  fieldClassName,
} from "@ranza/ui";
import {
  updateEndpointAction,
  type IntegrationsOutcome,
} from "../../../server/integrations";
import { usePickerLabels } from "../../../lib/picker-labels";
import { outcomeKey } from "../outcome-message";
import { eventKey, WEBHOOK_EVENT_TYPES } from "../types";

/** The Property choice that means every Property; a Property id is never this. */
const ALL_PROPERTIES = "all";

export interface EndpointProperty {
  propertyId: string;
  propertyName: string;
}

interface EditEndpointDialogProps {
  endpoint: {
    id: string;
    name: string;
    url: string;
    eventTypes: readonly string[];
    reportsFor: string | null;
    enabled: boolean;
  };
  locale: string;
  /** The Property the screen is open at, which the command is made from. */
  propertyId: string;
  /** The Organization's Properties the viewer can see, to choose one from. */
  properties: readonly EndpointProperty[];
}

/**
 * Edits an endpoint where its card is: name, address, events, the one Property
 * it reports for, and whether it is on. The form opens already holding what the
 * endpoint is, and asks to save only once something differs from it. The
 * signing secret is not here; rotating it is its own act (ADR 0086).
 */
export function EditEndpointDialog({
  endpoint,
  locale,
  propertyId,
  properties,
}: EditEndpointDialogProps) {
  const t = useTranslations("integrations");
  const e = useTranslations("integrations.endpointEdit");
  const all = useTranslations();
  const pickerLabels = usePickerLabels(e("propertyPlaceholder"));
  const initial = {
    name: endpoint.name,
    url: endpoint.url,
    eventTypes: endpoint.eventTypes,
    reportsFor: endpoint.reportsFor ?? ALL_PROPERTIES,
    enabled: endpoint.enabled,
  };
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(initial.name);
  const [url, setUrl] = useState(initial.url);
  const [eventTypes, setEventTypes] = useState<readonly string[]>(
    initial.eventTypes,
  );
  const [reportsFor, setReportsFor] = useState(initial.reportsFor);
  const [enabled, setEnabled] = useState(initial.enabled);
  const [outcome, setOutcome] = useState<IntegrationsOutcome>({
    status: "idle",
  });
  const [pending, startWorking] = useTransition();

  function reopen(next: boolean) {
    setOpen(next);
    setName(initial.name);
    setUrl(initial.url);
    setEventTypes(initial.eventTypes);
    setReportsFor(initial.reportsFor);
    setEnabled(initial.enabled);
    setOutcome({ status: "idle" });
  }

  function toggle(eventType: string, checked: boolean) {
    setOutcome({ status: "idle" });
    setEventTypes((current) =>
      checked
        ? [...current, eventType]
        : current.filter((existing) => existing !== eventType),
    );
  }

  const changed =
    name !== initial.name ||
    url !== initial.url ||
    reportsFor !== initial.reportsFor ||
    enabled !== initial.enabled ||
    eventTypes.length !== initial.eventTypes.length ||
    eventTypes.some((eventType) => !initial.eventTypes.includes(eventType));
  const ready =
    name.trim() !== "" && url.trim() !== "" && eventTypes.length > 0;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    startWorking(async () => {
      let result: IntegrationsOutcome;
      try {
        result = await updateEndpointAction(locale, propertyId, endpoint.id, {
          name,
          url,
          eventTypes,
          reportsFor: reportsFor === ALL_PROPERTIES ? null : reportsFor,
          enabled,
        });
      } catch (error: unknown) {
        console.error("integrations.update_endpoint_unreachable", error);
        result = { status: "error" };
      }
      if (result.status === "done") {
        setOpen(false);
        return;
      }
      setOutcome(result);
    });
  }

  const failureKey = outcomeKey(outcome);
  let hint: string | null = null;
  if (!ready) hint = t("endpointHintMissing");
  else if (!changed) hint = e("unchanged");

  return (
    <Dialog onOpenChange={reopen} open={open}>
      <DialogTrigger asChild>
        <Button
          aria-label={e("editNamed", { name: endpoint.name })}
          size="sm"
          type="button"
          variant="outline"
        >
          <Pencil aria-hidden="true" className="size-3.5" />
          {e("edit")}
        </Button>
      </DialogTrigger>
      <DialogContent className={dialogFrameClassName("medium")}>
        <form className="grid" onSubmit={submit}>
          <DialogMasthead
            art="/illustrations/dialogs/webhook.svg"
            eyebrow={e("editTitle")}
            heading={endpoint.name}
          />
          <DialogBody>
            <DialogDescription className="sr-only">
              {e("editDescription")}
            </DialogDescription>
            <DialogSection
              labelFor="edit-endpoint-name"
              tag={{ label: all("dialogTagRequired"), required: true }}
              title={t("nameLabel")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                id="edit-endpoint-name"
                onChange={(event) => {
                  setName(event.target.value);
                  setOutcome({ status: "idle" });
                }}
                required
                value={name}
              />
            </DialogSection>
            <DialogSection
              hint={t("urlHint")}
              labelFor="edit-endpoint-url"
              tag={{ label: all("dialogTagRequired"), required: true }}
              title={t("urlLabel")}
            >
              <Input
                autoComplete="off"
                className={fieldClassName}
                dir="ltr"
                id="edit-endpoint-url"
                inputMode="url"
                onChange={(event) => {
                  setUrl(event.target.value);
                  setOutcome({ status: "idle" });
                }}
                required
                type="url"
                value={url}
              />
            </DialogSection>
            <DialogSection
              hint={e("propertyHint")}
              labelFor="edit-endpoint-property"
              title={e("propertyLabel")}
            >
              <Combobox
                id="edit-endpoint-property"
                labels={pickerLabels}
                onValueChange={(value) => {
                  setReportsFor(value);
                  setOutcome({ status: "idle" });
                }}
                options={[
                  { value: ALL_PROPERTIES, label: e("allProperties") },
                  ...properties.map((property) => ({
                    value: property.propertyId,
                    label: property.propertyName,
                  })),
                ]}
                value={reportsFor}
              />
            </DialogSection>
            <DialogSection
              tag={{ label: all("dialogTagRequired"), required: true }}
              title={t("eventsLabel")}
            >
              <div className="grid gap-2">
                {WEBHOOK_EVENT_TYPES.map((eventType) => (
                  <TickRow
                    checked={eventTypes.includes(eventType)}
                    id={`edit-endpoint-event-${eventType}`}
                    key={eventType}
                    name="event"
                    onCheckedChange={(checked) => toggle(eventType, checked)}
                    value={eventType}
                  >
                    {t(`events.${eventKey(eventType)}`)}
                  </TickRow>
                ))}
              </div>
            </DialogSection>
            <DialogSection hint={e("enabledHint")} title={e("enabledLabel")}>
              <TickRow
                checked={enabled}
                id="edit-endpoint-enabled"
                name="enabled"
                onCheckedChange={(checked) => {
                  setEnabled(checked);
                  setOutcome({ status: "idle" });
                }}
                value="enabled"
              >
                {e("enabledOn")}
              </TickRow>
            </DialogSection>
            {failureKey ? (
              <div aria-live="polite" className="py-5">
                <FormError>{t(failureKey)}</FormError>
              </div>
            ) : null}
          </DialogBody>
          <DialogActions hint={hint}>
            <CancelButton
              disabled={pending}
              onClick={() => reopen(false)}
              type="button"
            >
              {t("dismiss")}
            </CancelButton>
            <ArrowButton disabled={pending || !ready || !changed} type="submit">
              {pending ? e("saving") : e("save")}
            </ArrowButton>
          </DialogActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { FileText, Paperclip } from "lucide-react";
import { isolate, type SupportedLocale } from "@ranza/i18n";
import {
  Button,
  DialogSection,
  FormError,
  Input,
  fieldClassName,
} from "@ranza/ui";
import { ATTACHMENT_LIMITS } from "../../../server/attachment-limits";
import {
  loadRequestAttachments,
  type RequestAttachments,
} from "../../../server/maintenance";
import { staffName } from "../../../lib/staff-name";
import { formatInstant } from "./look";

type Failure =
  "tooLarge" | "wrongType" | "refused" | "invalid" | "unavailable" | "failed";

const ACCEPT = ATTACHMENT_LIMITS.contentTypes.join(",");

function sizeLabel(bytes: number, locale: SupportedLocale): string {
  const megabytes = bytes / (1024 * 1024);
  return megabytes >= 1
    ? new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "megabyte",
        maximumFractionDigits: 1,
      }).format(megabytes)
    : new Intl.NumberFormat(locale, {
        style: "unit",
        unit: "kilobyte",
        maximumFractionDigits: 0,
      }).format(Math.max(1, Math.round(bytes / 1024)));
}

async function send(
  requestId: string,
  file: File,
  caption: string,
): Promise<Failure | null> {
  if (file.size > ATTACHMENT_LIMITS.maxBytes) return "tooLarge";
  if (!ATTACHMENT_LIMITS.contentTypes.includes(file.type)) {
    return "wrongType";
  }
  const form = new FormData();
  form.set("file", file);
  if (caption.trim() !== "") form.set("caption", caption.trim());
  try {
    const response = await fetch(
      `/api/maintenance/requests/${requestId}/attachments`,
      { method: "POST", body: form },
    );
    if (response.ok) return null;
    const body = (await response.json().catch(() => null)) as {
      status?: string;
    } | null;
    switch (body?.status) {
      case "tooLarge":
      case "refused":
      case "invalid":
      case "unavailable":
        return body.status;
      default:
        return "failed";
    }
  } catch (error: unknown) {
    // The network, which no server log can see.
    console.error("uploading an attachment failed", { requestId }, error);
    return "failed";
  }
}

/**
 * The photographs and PDFs on a work order (RANZ-33, ADR 0074).
 *
 * Choosing a file sends it: there is no second button to find, and a caption is
 * one optional line typed before. Files can be dropped on the section as well.
 * A deployment with no file storage shows nothing here, rather than a control
 * that can only fail. Who may attach is the database's answer, and a refusal is
 * said in words.
 */
export function RequestAttachmentsSection({
  requestId,
  locale,
  timeZone,
}: {
  requestId: string;
  locale: SupportedLocale;
  timeZone: string;
}) {
  const t = useTranslations("maintenance");
  const input = useRef<HTMLInputElement>(null);
  const [listing, setListing] = useState<
    RequestAttachments | "loading" | "failed"
  >("loading");
  const [caption, setCaption] = useState("");
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [added, setAdded] = useState(0);
  const [dragging, setDragging] = useState(false);

  const reload = useCallback(async () => {
    try {
      setListing(await loadRequestAttachments(requestId));
    } catch (error: unknown) {
      console.error("loading attachments failed", { requestId }, error);
      setListing("failed");
    }
  }, [requestId]);

  useEffect(() => {
    setListing("loading");
    setFailure(null);
    setAdded(0);
    void reload();
  }, [reload]);

  async function upload(files: File[]) {
    if (files.length === 0 || sending) return;
    setSending(true);
    setFailure(null);
    setAdded(0);
    let stored = 0;
    for (const file of files) {
      const refused = await send(requestId, file, caption);
      if (refused) {
        setFailure(refused);
        break;
      }
      stored += 1;
    }
    setAdded(stored);
    if (stored > 0) {
      setCaption("");
      await reload();
    }
    setSending(false);
    if (input.current) input.current.value = "";
  }

  if (listing === "loading") return null;
  if (listing !== "failed" && !listing.available) return null;

  const items = listing === "failed" ? [] : listing.items;
  const message = failure
    ? t(`attachments.${failure}`, {
        max: sizeLabel(ATTACHMENT_LIMITS.maxBytes, locale),
      })
    : listing === "failed"
      ? t("attachments.loadFailed")
      : null;

  return (
    <DialogSection title={t("attachments.title")}>
      <div
        className={
          dragging
            ? "grid gap-3 outline-dashed outline-1 outline-offset-4 outline-ring"
            : "grid gap-3"
        }
        onDragLeave={() => setDragging(false)}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void upload(Array.from(event.dataTransfer.files));
        }}
      >
        {items.length === 0 ? (
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("attachments.empty")}
          </p>
        ) : (
          <ul className="m-0 grid list-none gap-3 p-0">
            {items.map((item) => (
              <li className="flex items-center gap-3" key={item.attachmentId}>
                <a
                  aria-label={t("attachments.open", {
                    name: isolate(item.filename),
                  })}
                  className="flex size-14 shrink-0 items-center justify-center overflow-hidden border border-border bg-muted"
                  href={`/api/maintenance/attachments/${item.attachmentId}`}
                  rel="noreferrer"
                  target="_blank"
                >
                  {item.contentType.startsWith("image/") ? (
                    <img
                      alt=""
                      className="size-full object-cover"
                      height={56}
                      loading="lazy"
                      src={`/api/maintenance/attachments/${item.attachmentId}`}
                      width={56}
                    />
                  ) : (
                    <FileText aria-hidden="true" className="size-6" />
                  )}
                </a>
                <div className="grid min-w-0 gap-0.5">
                  <a
                    className="truncate text-sm font-medium underline-offset-2 hover:underline"
                    href={`/api/maintenance/attachments/${item.attachmentId}`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {isolate(item.filename)}
                  </a>
                  {item.caption ? (
                    <span className="text-step--1">
                      {isolate(item.caption)}
                    </span>
                  ) : null}
                  <span className="text-step--1 text-muted-foreground">
                    {t("attachments.by", {
                      who: isolate(
                        staffName(item.uploaderEmail, t("formerStaff")),
                      ),
                      when: formatInstant(item.createdAt, locale, timeZone),
                      size: sizeLabel(item.sizeBytes, locale),
                    })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-2">
          <label className="sr-only" htmlFor="attachment-caption">
            {t("attachments.caption")}
          </label>
          <Input
            className={fieldClassName}
            disabled={sending}
            id="attachment-caption"
            maxLength={200}
            onChange={(event) => setCaption(event.target.value)}
            placeholder={t("attachments.caption")}
            value={caption}
          />
          <input
            accept={ACCEPT}
            aria-label={t("attachments.add")}
            className="sr-only"
            multiple
            onChange={(event) =>
              void upload(Array.from(event.target.files ?? []))
            }
            ref={input}
            tabIndex={-1}
            type="file"
          />
          <Button
            className="justify-self-start"
            disabled={sending}
            onClick={() => input.current?.click()}
            size="sm"
            variant="outline"
          >
            <Paperclip aria-hidden="true" className="size-4" />
            {sending ? t("attachments.sending") : t("attachments.add")}
          </Button>
          <p className="m-0 text-step--1 text-muted-foreground">
            {t("attachments.hint", {
              max: sizeLabel(ATTACHMENT_LIMITS.maxBytes, locale),
            })}
          </p>
        </div>

        <div aria-live="polite" className="min-h-5">
          {message ? (
            <FormError>{message}</FormError>
          ) : added > 0 ? (
            <p className="m-0 text-step--1 text-success">
              {t("attachments.added", { count: added })}
            </p>
          ) : null}
        </div>
      </div>
    </DialogSection>
  );
}

import "server-only";
import {
  ATTACHMENT_MAX_BYTES,
  AttachmentsUnavailableError,
} from "@ranza/maintenance";
import { getComposition } from "./composition";
import { currentViewer, unauthenticatedResponse } from "./viewer";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * What the form around the file may add to it: a caption and the boundaries of
 * the multipart body. The request is refused on its declared size before a byte
 * is read, so a ten-megabyte limit is not a ten-gigabyte buffer.
 */
const FORM_ALLOWANCE_BYTES = 64 * 1024;

export type AttachmentUploadStatus =
  "done" | "invalid" | "tooLarge" | "refused" | "unavailable";

function answer(
  status: AttachmentUploadStatus,
  httpStatus: number,
  extra: Record<string, unknown> = {},
): Response {
  return Response.json({ status, ...extra }, { status: httpStatus });
}

/** `filename*` carries any name; the plain `filename` is an ASCII fallback. */
function contentDisposition(
  kind: "inline" | "attachment",
  name: string,
): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}

/**
 * Attaches the file in a multipart request to a work order.
 *
 * A route and not a server action, because an action's body is bounded by the
 * framework at four megabytes for every action in the application and an
 * attachment may be ten. The body is bounded here instead, per request.
 */
export async function uploadAttachmentResponse(
  request: Request,
  requestId: string,
): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();
  if (!UUID.test(requestId)) return answer("invalid", 400);

  const declared = Number(request.headers.get("content-length"));
  if (
    !Number.isFinite(declared) ||
    declared <= 0 ||
    declared > ATTACHMENT_MAX_BYTES + FORM_ALLOWANCE_BYTES
  ) {
    return answer("tooLarge", 413);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return answer("invalid", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return answer("invalid", 400);
  if (file.size > ATTACHMENT_MAX_BYTES) return answer("tooLarge", 413);
  const caption = form.get("caption");

  try {
    const { attachmentId } = await getComposition().maintenance.attach(
      viewer.userId,
      requestId,
      {
        filename: file.name,
        contentType: file.type,
        body: new Uint8Array(await file.arrayBuffer()),
        caption: typeof caption === "string" ? caption : null,
      },
    );
    return answer("done", 201, { attachmentId });
  } catch (error: unknown) {
    if (error instanceof AttachmentsUnavailableError) {
      return answer("unavailable", 503);
    }
    if (error instanceof Error && error.name === "MaintenanceInputError") {
      return answer("invalid", 400);
    }
    if (error instanceof Error && error.name === "MaintenanceRefusedError") {
      return answer("refused", 403);
    }
    console.error("maintenance.attachment_upload_failed", { requestId, error });
    return new Response(null, { status: 500 });
  }
}

/**
 * One attachment's bytes, for a Staff Member who may see its work order. For
 * anyone else, a file that is gone and one that never existed are the same
 * bodiless 404.
 */
export async function attachmentFileResponse(
  attachmentId: string,
): Promise<Response> {
  const viewer = await currentViewer();
  if (!viewer) return unauthenticatedResponse();
  if (!UUID.test(attachmentId)) return new Response(null, { status: 404 });

  try {
    const file = await getComposition().maintenance.readAttachment(
      viewer.userId,
      attachmentId,
    );
    if (!file) return new Response(null, { status: 404 });
    const isImage = file.contentType.startsWith("image/");
    return new Response(new Uint8Array(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Length": String(file.body.byteLength),
        "Content-Disposition": contentDisposition(
          isImage ? "inline" : "attachment",
          file.filename,
        ),
        // A file somebody uploaded is never run as anything: it is not sniffed
        // into another type, and a page that somehow rendered it may load nothing.
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: unknown) {
    if (error instanceof AttachmentsUnavailableError) {
      return new Response(null, { status: 404 });
    }
    console.error("maintenance.attachment_read_failed", {
      attachmentId,
      error,
    });
    return new Response(null, { status: 500 });
  }
}

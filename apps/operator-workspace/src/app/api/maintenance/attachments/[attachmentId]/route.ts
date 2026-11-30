import { attachmentFileResponse } from "../../../../../server/maintenance-attachments";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ attachmentId: string }> },
): Promise<Response> {
  const { attachmentId } = await params;
  return attachmentFileResponse(attachmentId);
}

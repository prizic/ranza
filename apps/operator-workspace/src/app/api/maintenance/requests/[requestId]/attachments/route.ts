import { uploadAttachmentResponse } from "../../../../../../server/maintenance-attachments";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ requestId: string }> },
): Promise<Response> {
  const { requestId } = await params;
  return uploadAttachmentResponse(request, requestId);
}

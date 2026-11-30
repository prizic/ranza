/**
 * Hands a file the server built to the browser's Save dialog. A CSV gets a
 * byte-order mark so a spreadsheet opens Turkish and Arabic names as UTF-8.
 */
export function downloadFile(file: {
  filename: string;
  mimeType: string;
  content: string;
}): void {
  const bom = file.mimeType.startsWith("text/csv") ? "﻿" : "";
  const url = URL.createObjectURL(
    new Blob([bom, file.content], { type: file.mimeType }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = file.filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

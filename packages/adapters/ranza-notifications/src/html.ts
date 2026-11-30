import type { NotificationLocale } from "@ranza/platform-notifications";

/**
 * The one HTML shape every message shares, and the escaping that makes it safe
 * to put a person's name in it.
 *
 * Arabic gets `dir="rtl"` on the document and on the body, and an explicit
 * right alignment. Email clients do not share a CSS engine, so none of them can
 * be trusted with `text-align: start`; the direction attribute is the part that
 * every one of them honours, and the alignment is said outright beside it.
 *
 * Inline styles and a table, because that is the subset every client renders.
 * Sharp corners and one accent colour, as the product's own screens.
 */
const ENTITIES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) => ENTITIES[character] ?? character,
  );
}

/**
 * A link that is safe to put in an `href`.
 *
 * Only http and https, so a value that arrived as `javascript:` is refused
 * rather than escaped: escaping stops it breaking out of the attribute and does
 * nothing about what it is.
 */
export function assertWebAddress(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new RangeError("a link in a message must be a web address");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new RangeError("a link in a message must be a web address");
  }
  return parsed.href;
}

/** A subject is one line: a line break in it would end the header early. */
export function oneLine(value: string): string {
  return value
    .replace(/[\r\n\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface Layout {
  locale: NotificationLocale;
  title: string;
  greeting: string;
  paragraphs: readonly string[];
  details?: readonly { label: string; value: string }[];
  action?: { label: string; href: string };
  closing?: readonly string[];
}

const INK = "#1c2421";
const MUTED = "#5b6660";
const ACCENT = "#0b5d48";
const GROUND = "#f6f4ee";
const HAIRLINE = "#dcd8cc";

export function renderHtml(layout: Layout): string {
  const rtl = layout.locale === "ar";
  const dir = rtl ? "rtl" : "ltr";
  const align = rtl ? "right" : "left";
  const font = rtl
    ? "'IBM Plex Sans Arabic', Tahoma, Arial, sans-serif"
    : "'Geist', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";

  const paragraph = (text: string, color = INK) =>
    `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:${color};text-align:${align};">${escapeHtml(text)}</p>`;

  const details = layout.details?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;border-top:1px solid ${HAIRLINE};">${layout.details
        .map(
          (row) =>
            `<tr><td style="padding:10px 0;border-bottom:1px solid ${HAIRLINE};font-size:14px;color:${MUTED};text-align:${align};">${escapeHtml(row.label)}</td><td style="padding:10px 0;border-bottom:1px solid ${HAIRLINE};font-size:15px;color:${INK};text-align:${rtl ? "left" : "right"};">${escapeHtml(row.value)}</td></tr>`,
        )
        .join("")}</table>`
    : "";

  const action = layout.action
    ? `<p style="margin:8px 0 24px;text-align:${align};"><a href="${escapeHtml(assertWebAddress(layout.action.href))}" style="display:inline-block;padding:14px 24px;background:${ACCENT};color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">${escapeHtml(layout.action.label)}</a></p><p style="margin:0 0 24px;font-size:13px;line-height:1.5;color:${MUTED};text-align:${align};word-break:break-all;" dir="ltr">${escapeHtml(assertWebAddress(layout.action.href))}</p>`
    : "";

  return `<!doctype html>
<html lang="${layout.locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${escapeHtml(layout.title)}</title>
</head>
<body dir="${dir}" style="margin:0;padding:24px 12px;background:${GROUND};font-family:${font};color:${INK};">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid ${HAIRLINE};">
<tr><td dir="${dir}" style="padding:32px;text-align:${align};">
${paragraph(layout.greeting)}
${layout.paragraphs.map((text) => paragraph(text)).join("\n")}
${details}
${action}
${(layout.closing ?? []).map((text) => paragraph(text, MUTED)).join("\n")}
</td></tr>
</table>
</td></tr></table>
</body>
</html>`;
}

/** The same message as plain text, for the part of an email that is not HTML and for an sms. */
export function renderPlainText(layout: Layout): string {
  const lines: string[] = [
    layout.greeting,
    "",
    ...layout.paragraphs.flatMap((text) => [text, ""]),
  ];
  if (layout.details?.length) {
    lines.push(
      ...layout.details.map((row) => `${row.label}: ${row.value}`),
      "",
    );
  }
  if (layout.action) {
    lines.push(
      `${layout.action.label}:`,
      assertWebAddress(layout.action.href),
      "",
    );
  }
  lines.push(...(layout.closing ?? []));
  return lines.join("\n").trim();
}

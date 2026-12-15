// Shared layout of the e-mails answel sends (#391, decision of 2026-12-15).
//
// - Members of a workspace: direction A "Console" (docs/design/emails/directions/a), dark first
//   with a light fallback for clients that ask for it.
// - Visitors of a customer: neutral template in the customer's colors
//   (docs/design/emails/directions/visiteur), with no mention of answel at all.
//
// E-mail-safe HTML: tables, inline styles, 600 px at most, a hidden preheader, and a plain-text
// version built from the same blocks. Every text element carries its own color and every dark
// cell its own `bgcolor`, so the pairs stay readable when a client forces light mode or inverts
// colors (Gmail, Outlook). The answel wordmark is live text next to a self-contained mark, so it
// stays visible whatever the background.

export type Inline =
  | string
  | { strong: string }
  | { link: string; href: string }
  | { mono: string };

export type RichText = string | Inline[];

export type FactRow = { label: string; value: string; was?: string };

export type ThreadMessage = {
  author: string;
  detail?: string;
  time?: string;
  text: string;
  fromTeam: boolean;
  isNew?: boolean;
};

export type EmailBlock =
  | { type: "paragraph"; content: RichText; tone?: "muted" | "faint" }
  | { type: "status"; parts: string[] }
  | { type: "code"; label: string; code: string }
  | { type: "facts"; rows: FactRow[] }
  | { type: "button"; label: string; url: string }
  | { type: "quote"; text: string; meta?: string }
  | { type: "messages"; items: ThreadMessage[] };

export type RenderedEmail = { subject: string; html: string; text: string };

const MARK_URL = "https://answel.com/email/mark.png";
const LEGAL_LINE = "Kirako SASU, 47 rue Vivienne, 75002 Paris, France";

const SANS =
  "'Geist', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const MONO =
  "'Geist Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const SYSTEM_SANS = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

// Direction A, dark (default) and light (fallback) tokens
const DARK = {
  bg: "#050506",
  card: "#0D0E10",
  inset: "#08090A",
  border: "#232428",
  borderTop: "#33353A",
  text: "#EDEDED",
  muted: "#A1A1A1",
  faint: "#7A7A7A",
  accent: "#5CE1E6",
  onAccent: "#0A0A0A",
  newDot: "#4ADE80",
};

const LIGHT = {
  bg: "#F4F4F5",
  card: "#FFFFFF",
  inset: "#FAFAFA",
  border: "#E5E5E5",
  text: "#0A0A0A",
  muted: "#52525B",
  faint: "#71717A",
  accent: "#077A82",
  onAccent: "#FFFFFF",
};

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only http(s) links end up in an e-mail. */
export function safeUrl(value: string): string | null {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function inlines(content: RichText): Inline[] {
  return typeof content === "string" ? [content] : content;
}

type InlineColors = { strong: string; link: string; strongClass: string; linkClass: string };

function richHtml(content: RichText, colors: InlineColors): string {
  return inlines(content)
    .map((part) => {
      if (typeof part === "string") {
        return escapeHtml(part).replace(/\n/g, "<br>");
      }
      if ("strong" in part) {
        return `<strong class="${colors.strongClass}" style="color:${colors.strong};font-weight:600;">${escapeHtml(part.strong)}</strong>`;
      }
      if ("mono" in part) {
        return `<span style="font-family:${MONO};">${escapeHtml(part.mono)}</span>`;
      }
      const href = safeUrl(part.href);
      if (!href) {
        return escapeHtml(part.link);
      }
      return `<a href="${escapeHtml(href)}" class="${colors.linkClass}" style="color:${colors.link};text-decoration:underline;">${escapeHtml(part.link)}</a>`;
    })
    .join("");
}

function richText(content: RichText): string {
  return inlines(content)
    .map((part) => {
      if (typeof part === "string") return part;
      if ("strong" in part) return part.strong;
      if ("mono" in part) return part.mono;
      const href = safeUrl(part.href);
      return href ? `${part.link} (${href})` : part.link;
    })
    .join("");
}

// A hidden preview line, padded so clients do not pull body text into the inbox preview
function preheaderHtml(preheader: string): string {
  const padding = "&#847;&zwnj;&nbsp;".repeat(60);
  return `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:transparent;opacity:0;">${escapeHtml(preheader)}${padding}</div>`;
}

// Geist loads where the client allows it (Apple Mail, iOS); elsewhere the system fonts take over
function headHtml(
  title: string,
  scheme: "dark light" | "light dark",
  styles: string,
  fonts: boolean
): string {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no">
<meta name="color-scheme" content="${scheme}">
<meta name="supported-color-schemes" content="${scheme}">
<title>${escapeHtml(title)}</title>${fonts ? '\n<link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">' : ""}
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<style>
  :root { color-scheme: ${scheme}; supported-color-schemes: ${scheme}; }
  body { margin:0 !important; padding:0 !important; width:100% !important; -webkit-text-size-adjust:100%; }
  table, td { border-collapse:collapse; mso-table-lspace:0; mso-table-rspace:0; }
  img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
  a { text-decoration:none; }
  @media only screen and (max-width:620px) {
    .px { padding-left:20px !important; padding-right:20px !important; }
    .h1 { font-size:22px !important; line-height:28px !important; }
    .code { font-size:30px !important; letter-spacing:8px !important; }
    .fact-label, .fact-value { display:block !important; width:100% !important; text-align:left !important; }
    .fact-label { padding-bottom:2px !important; }
    .fact-value { padding-top:0 !important; border-top:0 !important; }
  }
${styles}
</style>
</head>`;
}

// ---------------------------------------------------------------------------------------------
// Members: direction A "Console"
// ---------------------------------------------------------------------------------------------

const MEMBER_STYLES = `
  @media (prefers-color-scheme: light) {
    .a-bg { background:${LIGHT.bg} !important; }
    .a-card { background:${LIGHT.card} !important; border-color:${LIGHT.border} !important; }
    .a-inset { background:${LIGHT.inset} !important; border-color:${LIGHT.border} !important; }
    .a-text { color:${LIGHT.text} !important; }
    .a-muted { color:${LIGHT.muted} !important; }
    .a-faint { color:${LIGHT.faint} !important; }
    .a-line { border-color:${LIGHT.border} !important; }
    .a-btn { background:${LIGHT.accent} !important; color:${LIGHT.onAccent} !important; }
    .a-link { color:${LIGHT.accent} !important; }
  }
  [data-ogsc] .a-text { color:${DARK.text} !important; }
  [data-ogsc] .a-muted { color:${DARK.muted} !important; }
  [data-ogsc] .a-faint { color:${DARK.faint} !important; }
  [data-ogsb] .a-bg { background:${DARK.bg} !important; }
  [data-ogsb] .a-card { background:${DARK.card} !important; }
  [data-ogsb] .a-inset { background:${DARK.inset} !important; }
`;

function memberButton(label: string, url: string): string {
  const href = safeUrl(url);
  if (!href) return "";
  const width = Math.max(160, label.length * 9 + 48);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0 0;"><tr><td>
<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${escapeHtml(href)}" style="height:44px;v-text-anchor:middle;width:${width}px;" arcsize="50%" stroke="f" fillcolor="${DARK.accent}"><w:anchorlock/><center style="color:${DARK.onAccent};font-family:Arial,sans-serif;font-size:14px;font-weight:600;">${escapeHtml(label)}</center></v:roundrect><![endif]-->
<!--[if !mso]><!--><a href="${escapeHtml(href)}" class="a-btn" style="display:inline-block;background:${DARK.accent};color:${DARK.onAccent};font-family:${SANS};font-size:14px;font-weight:600;line-height:20px;padding:12px 22px;border-radius:999px;mso-hide:all;">${escapeHtml(label)}</a><!--<![endif]-->
</td></tr></table>`;
}

function memberFacts(rows: FactRow[]): string {
  const cells = rows
    .map((row, index) => {
      const border = index === 0 ? "" : `border-top:1px solid ${DARK.border};`;
      const was = row.was
        ? ` <span class="a-faint" style="color:${DARK.faint};text-decoration:line-through;">${escapeHtml(row.was)}</span>`
        : "";
      return `<tr>
      <td class="fact-label a-faint a-line" style="padding:12px 12px 12px 0;${border}font-family:${MONO};font-size:12px;line-height:18px;letter-spacing:0.04em;text-transform:uppercase;color:${DARK.faint};">${escapeHtml(row.label)}</td>
      <td align="right" class="fact-value a-text a-line" style="padding:12px 0;${border}font-family:${SANS};font-size:14px;line-height:20px;color:${DARK.text};">${escapeHtml(row.value)}${was}</td>
    </tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-inset" bgcolor="${DARK.inset}" style="border-collapse:separate;background:${DARK.inset};border:1px solid ${DARK.border};border-radius:12px;margin:24px 0 0 0;">
    <tr><td style="padding:4px 20px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${cells}</table></td></tr>
  </table>`;
}

function memberMessages(items: ThreadMessage[]): string {
  const rows = items
    .map((item, index) => {
      const border = index === 0 ? "" : `border-top:1px solid ${DARK.border};`;
      const dot = item.isNew
        ? `<span style="color:${DARK.newDot};">&#9679;</span>&nbsp; `
        : "";
      const detail = item.detail
        ? `<br><span class="a-faint" style="font-size:12px;line-height:16px;color:${DARK.faint};">${escapeHtml(item.detail)}</span>`
        : "";
      const authorColor = item.fromTeam ? DARK.muted : DARK.text;
      const textClass = item.fromTeam ? "a-muted" : "a-text";
      return `<tr><td class="a-line" style="padding:16px 20px 0 20px;${border}">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
        <td valign="top" style="font-family:${SANS};font-size:14px;line-height:18px;">${dot}<span class="${textClass}" style="font-weight:600;color:${authorColor};">${escapeHtml(item.author)}</span>${detail}</td>
        <td align="right" valign="top" class="a-faint" style="font-family:${MONO};font-size:11px;line-height:16px;color:${DARK.faint};white-space:nowrap;">${escapeHtml(item.time ?? "")}</td>
      </tr></table>
    </td></tr>
    <tr><td class="${textClass}" style="padding:8px 20px 16px 20px;font-family:${SANS};font-size:15px;line-height:24px;color:${item.fromTeam ? DARK.muted : DARK.text};">${escapeHtml(item.text).replace(/\n/g, "<br>")}</td></tr>`;
    })
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-inset" bgcolor="${DARK.inset}" style="border-collapse:separate;background:${DARK.inset};border:1px solid ${DARK.border};border-radius:12px;margin:24px 0 0 0;">${rows}</table>`;
}

function memberBlock(block: EmailBlock): string {
  const colors = { strong: DARK.text, link: DARK.accent, strongClass: "a-text", linkClass: "a-link" };
  switch (block.type) {
    case "paragraph": {
      const tone = block.tone ?? "muted";
      const color = tone === "faint" ? DARK.faint : DARK.muted;
      const size = tone === "faint" ? "13px;line-height:20px" : "15px;line-height:24px";
      return `<p class="a-${tone}" style="margin:16px 0 0 0;font-family:${SANS};font-size:${size};color:${color};">${richHtml(block.content, colors)}</p>`;
    }
    case "status":
      return `<p class="a-muted" style="margin:12px 0 0 0;font-family:${MONO};font-size:12px;line-height:18px;letter-spacing:0.04em;text-transform:uppercase;color:${DARK.muted};"><span style="color:${DARK.newDot};">&#9679;</span>&nbsp; ${block.parts.map(escapeHtml).join(" &nbsp;&middot;&nbsp; ")}</p>`;
    case "code":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-inset" bgcolor="${DARK.inset}" style="border-collapse:separate;background:${DARK.inset};border:1px solid ${DARK.border};border-radius:12px;margin:24px 0 0 0;">
    <tr><td align="center" class="a-faint" style="padding:14px 16px 0 16px;font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:${DARK.faint};">${escapeHtml(block.label)}</td></tr>
    <tr><td align="center" class="code a-text" style="padding:6px 16px 20px 16px;font-family:${MONO};font-size:36px;line-height:44px;font-weight:500;letter-spacing:12px;color:${DARK.text};">${escapeHtml(block.code)}</td></tr>
  </table>`;
    case "facts":
      return memberFacts(block.rows);
    case "button":
      return memberButton(block.label, block.url);
    case "quote": {
      const meta = block.meta
        ? `<p class="a-faint" style="margin:0 0 6px 0;font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:0.04em;text-transform:uppercase;color:${DARK.faint};">${escapeHtml(block.meta)}</p>`
        : "";
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-inset" bgcolor="${DARK.inset}" style="border-collapse:separate;background:${DARK.inset};border:1px solid ${DARK.border};border-left:3px solid ${DARK.accent};border-radius:12px;margin:24px 0 0 0;">
    <tr><td style="padding:16px 20px;">${meta}<p class="a-text" style="margin:0;font-family:${SANS};font-size:15px;line-height:24px;color:${DARK.text};">${escapeHtml(block.text).replace(/\n/g, "<br>")}</p></td></tr>
  </table>`;
    }
    case "messages":
      return memberMessages(block.items);
  }
}

export type MemberEmail = {
  subject: string;
  preheader: string;
  // Small mono label at the top right: "Billing", "Sign-in", "Acme · Inbox"
  label: string;
  title: string;
  blocks: EmailBlock[];
  // Why the person gets this e-mail, above the legal line
  footer: RichText[];
};

/** An e-mail to a member of a workspace, in direction A "Console". */
export function renderMemberEmail(email: MemberEmail): RenderedEmail {
  const footerColors = {
    strong: DARK.faint,
    link: DARK.faint,
    strongClass: "a-faint",
    linkClass: "a-faint",
  };
  const footerLines = [
    ...email.footer,
    [{ link: "answel.com", href: "https://answel.com" }, ` · ${LEGAL_LINE}`] as Inline[],
  ]
    .map(
      (line, index, all) =>
        `<p class="a-faint" style="margin:0 0 ${index === all.length - 1 ? 0 : 6}px 0;color:${DARK.faint};">${richHtml(line, footerColors)}</p>`
    )
    .join("");

  const html = `${headHtml(email.subject, "dark light", MEMBER_STYLES, true)}
<body class="a-bg" style="margin:0;padding:0;background:${DARK.bg};">
${preheaderHtml(email.preheader)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-bg" bgcolor="${DARK.bg}" style="background:${DARK.bg};">
<tr><td align="center" style="padding:40px 16px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
  <tr><td style="padding:0 4px 20px 4px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
      <td align="left" valign="middle">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
          <td valign="middle" width="24" style="width:24px;"><img src="${MARK_URL}" width="24" height="24" alt="" style="display:block;width:24px;height:24px;"></td>
          <td valign="middle" class="a-text" style="padding-left:8px;font-family:${SANS};font-size:20px;line-height:24px;font-weight:600;letter-spacing:-0.02em;color:${DARK.text};">answel</td>
        </tr></table>
      </td>
      <td align="right" valign="middle" class="a-faint" style="font-family:${MONO};font-size:11px;line-height:16px;letter-spacing:0.08em;text-transform:uppercase;color:${DARK.faint};">${escapeHtml(email.label)}</td>
    </tr></table>
  </td></tr>
  <tr><td>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="a-card" bgcolor="${DARK.card}" style="border-collapse:separate;background:${DARK.card};border:1px solid ${DARK.border};border-top-color:${DARK.borderTop};border-radius:16px;">
      <tr><td class="px" style="padding:40px 40px 36px 40px;">
        <h1 class="h1 a-text" style="margin:0;font-family:${SANS};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-0.02em;color:${DARK.text};">${escapeHtml(email.title)}</h1>
        ${email.blocks.map(memberBlock).join("\n        ")}
      </td></tr>
    </table>
  </td></tr>
  <tr><td class="px" style="padding:24px 4px 0 4px;font-family:${MONO};font-size:11px;line-height:18px;color:${DARK.faint};">
    ${footerLines}
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;

  const text = [
    `answel · ${email.label}`,
    "",
    email.title,
    ...email.blocks.flatMap((block) => ["", blockText(block)]),
    "",
    "--",
    ...email.footer.map(richText),
    `answel.com · ${LEGAL_LINE}`,
  ].join("\n");

  return { subject: email.subject, html, text };
}

function blockText(block: EmailBlock): string {
  switch (block.type) {
    case "paragraph":
      return richText(block.content);
    case "status":
      return block.parts.join(" · ");
    case "code":
      return `${block.label}: ${block.code}`;
    case "facts":
      return block.rows
        .map((row) => `${row.label}: ${row.value}${row.was ? ` (instead of ${row.was})` : ""}`)
        .join("\n");
    case "button": {
      const href = safeUrl(block.url);
      return href ? `${block.label}: ${href}` : block.label;
    }
    case "quote":
      return [block.meta, ...block.text.split("\n").map((line) => `> ${line}`)]
        .filter((line): line is string => Boolean(line))
        .join("\n");
    case "messages":
      return block.items
        .map((item) => {
          const head = [item.isNew ? "[new]" : null, item.author, item.detail, item.time]
            .filter(Boolean)
            .join(" · ");
          return `${head}\n${item.text}`;
        })
        .join("\n\n");
  }
}

// ---------------------------------------------------------------------------------------------
// Visitors: neutral, in the customer's colors, no answel mention
// ---------------------------------------------------------------------------------------------

const VISITOR_DEFAULT_COLOR = "#1F1F1F";

/** A #rgb or #rrggbb color, or the neutral default. */
export function brandColor(value: string | null | undefined): string {
  const color = value?.trim() ?? "";
  if (/^#[0-9a-f]{6}$/i.test(color)) return color.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(color)) {
    return `#${color
      .slice(1)
      .split("")
      .map((c) => c + c)
      .join("")}`.toUpperCase();
  }
  return VISITOR_DEFAULT_COLOR;
}

function relativeLuminance(hex: string): number {
  const channels = [1, 3, 5].map((start) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

/** Text color that reads on a background of the given color. */
export function readableOn(hex: string): string {
  return relativeLuminance(hex) > 0.45 ? "#111111" : "#FFFFFF";
}

// Links in the brand color only when it reads on white; dark gray otherwise
function linkColor(hex: string): string {
  const contrast = 1.05 / (relativeLuminance(hex) + 0.05);
  return contrast >= 3 ? hex : "#1F1F1F";
}

const VISITOR_STYLES = `
  @media (prefers-color-scheme: dark) {
    .v-bg { background:#121212 !important; }
    .v-text { color:#E7E7E7 !important; }
    .v-muted { color:#A3A3A3 !important; }
    .v-line { border-color:#333333 !important; }
    .v-bubble { background:#1E1E1E !important; }
  }
  [data-ogsc] .v-text { color:#E7E7E7 !important; }
  [data-ogsc] .v-muted { color:#A3A3A3 !important; }
`;

export type VisitorBrand = {
  name: string;
  color?: string | null;
  logoUrl?: string | null;
};

export type VisitorEmail = {
  subject: string;
  preheader: string;
  brand: VisitorBrand;
  blocks: EmailBlock[];
  footer: RichText[];
};

function visitorBlock(block: EmailBlock, accent: string): string {
  const colors = {
    strong: "#1F1F1F",
    link: linkColor(accent),
    strongClass: "v-text",
    linkClass: "",
  };
  switch (block.type) {
    case "paragraph": {
      const faint = block.tone === "faint";
      return `<p class="${faint ? "v-muted" : "v-text"}" style="margin:0 0 16px 0;font-family:${SYSTEM_SANS};font-size:${faint ? "13px;line-height:20px" : "15px;line-height:24px"};color:${faint ? "#767676" : "#1F1F1F"};">${richHtml(block.content, colors)}</p>`;
    }
    case "button": {
      const href = safeUrl(block.url);
      if (!href) return "";
      const fg = readableOn(accent);
      return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px 0;"><tr><td bgcolor="${accent}" style="border-radius:8px;background:${accent};">
<a href="${escapeHtml(href)}" style="display:inline-block;padding:11px 20px;font-family:${SYSTEM_SANS};font-size:14px;font-weight:600;line-height:20px;color:${fg};border-radius:8px;">${escapeHtml(block.label)}</a>
</td></tr></table>`;
    }
    case "messages":
      return block.items
        .map((item) => {
          const meta = [item.author, item.time].filter(Boolean).map((part) => escapeHtml(part!)).join(" &middot; ");
          const bubble = item.fromTeam
            ? ""
            : ` class="v-bubble" bgcolor="#F4F4F4" style="background:#F4F4F4;border-radius:10px;padding:12px 14px;"`;
          return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;"><tr><td${bubble || ' style="padding:0;"'}>
  <p class="v-muted" style="margin:0 0 4px 0;font-family:${SYSTEM_SANS};font-size:12px;line-height:18px;color:#767676;">${meta}</p>
  <p class="v-text" style="margin:0;font-family:${SYSTEM_SANS};font-size:15px;line-height:24px;color:#1F1F1F;">${escapeHtml(item.text).replace(/\n/g, "<br>")}</p>
</td></tr></table>`;
        })
        .join("\n");
    case "quote":
      return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px 0;"><tr><td class="v-line v-muted" style="border-left:3px solid #E5E5E5;padding:0 0 0 14px;font-family:${SYSTEM_SANS};font-size:14px;line-height:22px;color:#767676;">${escapeHtml(block.text).replace(/\n/g, "<br>")}</td></tr></table>`;
    case "facts":
      return block.rows
        .map(
          (row) =>
            `<p class="v-text" style="margin:0 0 6px 0;font-family:${SYSTEM_SANS};font-size:14px;line-height:22px;color:#1F1F1F;"><span class="v-muted" style="color:#767676;">${escapeHtml(row.label)}:</span> ${escapeHtml(row.value)}</p>`
        )
        .join("");
    case "status":
      return `<p class="v-muted" style="margin:0 0 16px 0;font-family:${SYSTEM_SANS};font-size:12px;line-height:18px;color:#767676;">${block.parts.map(escapeHtml).join(" &middot; ")}</p>`;
    case "code":
      return `<p class="v-text" style="margin:0 0 16px 0;font-family:${MONO};font-size:28px;line-height:36px;letter-spacing:6px;color:#1F1F1F;">${escapeHtml(block.code)}</p>`;
  }
}

/** An e-mail to a visitor, on behalf of a customer: their name and colors, nothing of answel. */
export function renderVisitorEmail(email: VisitorEmail): RenderedEmail {
  const accent = brandColor(email.brand.color);
  const logoUrl = email.brand.logoUrl ? safeUrl(email.brand.logoUrl) : null;
  const initial = (email.brand.name.trim()[0] ?? "?").toUpperCase();
  const badge = logoUrl
    ? `<td width="28" height="28" valign="middle" style="width:28px;height:28px;"><img src="${escapeHtml(logoUrl)}" width="28" height="28" alt="${escapeHtml(initial)}" style="display:block;width:28px;height:28px;border-radius:7px;"></td>`
    : `<td width="28" height="28" align="center" valign="middle" bgcolor="${accent}" style="width:28px;height:28px;border-radius:7px;background:${accent};font-family:${SYSTEM_SANS};font-size:15px;font-weight:700;color:${readableOn(accent)};">${escapeHtml(initial)}</td>`;
  const footerColors = { strong: "#767676", link: "#767676", strongClass: "v-muted", linkClass: "v-muted" };

  const html = `${headHtml(email.subject, "light dark", VISITOR_STYLES, false)}
<body class="v-bg" style="margin:0;padding:0;background:#FFFFFF;">
${preheaderHtml(email.preheader)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="v-bg" bgcolor="#FFFFFF" style="background:#FFFFFF;">
<tr><td align="center" style="padding:32px 16px;">
<!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
  <tr><td class="px" style="padding:0 24px 28px 24px;">
    <table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
      ${badge}
      <td valign="middle" class="v-text" style="padding-left:10px;font-family:${SYSTEM_SANS};font-size:16px;font-weight:600;color:#1F1F1F;">${escapeHtml(email.brand.name)}</td>
    </tr></table>
  </td></tr>
  <tr><td class="px" style="padding:0 24px;">
    ${email.blocks.map((block) => visitorBlock(block, accent)).join("\n    ")}
  </td></tr>
  <tr><td class="px" style="padding:16px 24px 0 24px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td class="v-line v-muted" style="border-top:1px solid #EBEBEB;padding-top:16px;font-family:${SYSTEM_SANS};font-size:12px;line-height:18px;color:#767676;">
      ${email.footer.map((line) => richHtml(line, footerColors)).join("<br>")}
    </td></tr></table>
  </td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table>
</body>
</html>`;

  const text = [
    email.brand.name,
    ...email.blocks.flatMap((block) => ["", blockText(block)]),
    "",
    "--",
    ...email.footer.map(richText),
  ].join("\n");

  return { subject: email.subject, html, text };
}

// ---------------------------------------------------------------------------------------------
// Dates (UTC: the recipient's time zone is unknown)
// ---------------------------------------------------------------------------------------------

/** "December 18, 2026" */
export function formatEmailDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** "Dec 15, 14:32 UTC" */
export function formatEmailDateTime(timestamp: number): string {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "";
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
  return `${day}, ${time} UTC`;
}

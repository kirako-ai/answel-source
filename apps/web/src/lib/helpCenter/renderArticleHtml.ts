import MarkdownIt from "markdown-it";

/**
 * Server-side Markdown rendering of public help center articles (#188).
 *
 * The browser renderer (`parseMarkdown`) sanitizes with DOMPurify, which needs a DOM. On the
 * server, Markdown is rendered by markdown-it and raw HTML inside the Markdown goes through a
 * tag allowlist: allowed tags are kept without their attributes (images keep a safe `src` and
 * `alt`), every other tag is dropped and stray `<` `>` are escaped.
 */

const FRONTMATTER_BLOCK_REGEX = /^\uFEFF?---\s*\r?\n[\s\S]*?\r?\n---(?:\s*\r?\n)?/;

const SAFE_HTML_TAGS = new Set([
  "b",
  "blockquote",
  "br",
  "code",
  "del",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "i",
  "kbd",
  "li",
  "ol",
  "p",
  "pre",
  "strong",
  "sub",
  "sup",
  "table",
  "tbody",
  "td",
  "th",
  "thead",
  "tr",
  "u",
  "ul",
]);
const VOID_TAGS = new Set(["br", "hr", "img"]);
const DROPPED_WITH_CONTENT = /<(script|style|iframe|object|embed|template|noscript)\b[\s\S]*?<\/\1\s*>/gi;
const HTML_TAG_REGEX = /<\/?([a-zA-Z][a-zA-Z0-9-]*)\b((?:[^>"']|"[^"]*"|'[^']*')*)\/?>/g;

function escapeHtml(value: string): string {
  return value
    .replace(/&(?!(?:[a-z]+|#[0-9]+|#x[0-9a-f]+);)/gi, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

export function isSafeUrl(rawUrl: string, options: { allowMailto: boolean }): boolean {
  const url = rawUrl.trim();
  // Browsers ignore control characters in URLs, which could hide a "javascript:" scheme.
  if (!url || hasControlCharacter(url)) {
    return false;
  }
  const protocol = url.match(/^([a-z][a-z0-9+.-]*):/i)?.[1]?.toLowerCase();
  if (!protocol) {
    return true;
  }
  if (protocol === "http" || protocol === "https") {
    return true;
  }
  return options.allowMailto && (protocol === "mailto" || protocol === "tel");
}

function readAttribute(attributes: string, name: string): string | null {
  const match = attributes.match(
    new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, "i")
  );
  return match ? (match[1] ?? match[2] ?? match[3] ?? "") : null;
}

/** Keeps allowed tags (without attributes) from a raw HTML fragment and escapes the rest. */
export function sanitizeHtmlFragment(html: string): string {
  const withoutDangerousBlocks = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(DROPPED_WITH_CONTENT, "");
  let output = "";
  let lastIndex = 0;

  for (const match of withoutDangerousBlocks.matchAll(HTML_TAG_REGEX)) {
    const [fullTag, rawName, attributes] = match;
    output += escapeHtml(withoutDangerousBlocks.slice(lastIndex, match.index));
    lastIndex = match.index + fullTag.length;

    const name = rawName.toLowerCase();
    const isClosing = fullTag.startsWith("</");

    if (name === "img" && !isClosing) {
      const src = readAttribute(attributes, "src");
      if (src && isSafeUrl(src, { allowMailto: false })) {
        const alt = readAttribute(attributes, "alt") ?? "";
        output += `<img src="${escapeAttribute(src)}" alt="${escapeAttribute(alt)}" loading="lazy">`;
      }
      continue;
    }
    if (!SAFE_HTML_TAGS.has(name)) {
      continue;
    }
    if (isClosing) {
      output += VOID_TAGS.has(name) ? "" : `</${name}>`;
    } else {
      output += `<${name}>`;
    }
  }

  output += escapeHtml(withoutDangerousBlocks.slice(lastIndex));
  return output;
}

const markdown = new MarkdownIt({ html: true, linkify: true, breaks: true });

markdown.validateLink = (url: string) => isSafeUrl(url, { allowMailto: true });

markdown.renderer.rules.html_block = (tokens, index) => sanitizeHtmlFragment(tokens[index].content);
markdown.renderer.rules.html_inline = (tokens, index) =>
  sanitizeHtmlFragment(tokens[index].content);

const defaultLinkOpen =
  markdown.renderer.rules.link_open ??
  ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options));

markdown.renderer.rules.link_open = (tokens, index, options, env, self) => {
  const token = tokens[index];
  const href = token.attrGet("href") ?? "";
  if (/^https?:/i.test(href)) {
    token.attrSet("target", "_blank");
    token.attrSet("rel", "noopener noreferrer");
  }
  return defaultLinkOpen(tokens, index, options, env, self);
};

const defaultImage =
  markdown.renderer.rules.image ??
  ((tokens, index, options, _env, self) => self.renderToken(tokens, index, options));

markdown.renderer.rules.image = (tokens, index, options, env, self) => {
  tokens[index].attrSet("loading", "lazy");
  return defaultImage(tokens, index, options, env, self);
};

export function renderArticleHtml(content: string): string {
  return markdown.render(content.replace(FRONTMATTER_BLOCK_REGEX, ""));
}

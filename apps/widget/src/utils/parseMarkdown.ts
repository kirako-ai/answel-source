import {
  parseMarkdown as parseSharedMarkdown,
  stripMarkdownFrontmatter as stripSharedMarkdownFrontmatter,
  toPlainTextExcerpt as buildSharedPlainTextExcerpt,
  type ParseMarkdownOptions,
} from "@answel/web-shared";

const WIDGET_MARKDOWN_OPTIONS: ParseMarkdownOptions = {
  linkTarget: "_blank",
  linkRel: "noopener noreferrer",
};

export const stripMarkdownFrontmatter = stripSharedMarkdownFrontmatter;
export function toPlainTextExcerpt(markdownInput: string, maxLength = 100): string {
  return buildSharedPlainTextExcerpt(markdownInput, maxLength);
}

export function parseMarkdown(
  markdownInput: string,
  options?: Pick<ParseMarkdownOptions, "allowImages" | "allowedLinkHosts">
): string {
  return parseSharedMarkdown(markdownInput, { ...WIDGET_MARKDOWN_OPTIONS, ...options });
}

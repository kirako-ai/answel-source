import {
  parseMarkdown as parseSharedMarkdown,
  type ParseMarkdownOptions,
} from "@answel/web-shared";

const WEB_MARKDOWN_OPTIONS: ParseMarkdownOptions = {
  linkTarget: "_blank",
  linkRel: "noopener noreferrer",
};

export function parseMarkdown(
  markdownInput: string,
  options?: Pick<ParseMarkdownOptions, "allowImages">
): string {
  return parseSharedMarkdown(markdownInput, { ...WEB_MARKDOWN_OPTIONS, ...options });
}

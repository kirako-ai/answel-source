import { describe, expect, it } from "vitest";
import { isSafeUrl, renderArticleHtml, sanitizeHtmlFragment } from "../renderArticleHtml";

describe("renderArticleHtml", () => {
  it("renders Markdown to HTML on the server", () => {
    const html = renderArticleHtml("# Title\n\nSome **bold** text.\n\n- one\n- two");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<li>one</li>");
  });

  it("strips frontmatter", () => {
    expect(renderArticleHtml("---\ntitle: x\n---\nBody")).toBe("<p>Body</p>\n");
  });

  it("opens external links in a new tab and lazy-loads images", () => {
    const html = renderArticleHtml("[Site](https://example.com) ![Alt](https://example.com/a.png)");
    expect(html).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">Site</a>'
    );
    expect(html).toContain('loading="lazy"');
  });

  it("drops dangerous links and raw HTML", () => {
    const html = renderArticleHtml(
      [
        "[click](javascript:alert(1))",
        "",
        '<script>alert("x")</script>',
        "",
        '<img src="x" onerror="alert(1)">',
        "",
        '<a href="javascript:alert(1)">bad</a>',
        "",
        '<p onclick="alert(1)">para</p>',
        "",
        '<iframe src="https://evil.example"></iframe>',
      ].join("\n")
    );
    expect(html).not.toContain("href=\"javascript:");
    expect(html).not.toMatch(/<a [^>]*javascript/);
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
    expect(html).not.toContain("onclick");
    expect(html).not.toContain("<iframe");
    expect(html).toContain("<p>para</p>");
  });
});

describe("sanitizeHtmlFragment", () => {
  it("keeps allowed tags without attributes and escapes stray brackets", () => {
    expect(sanitizeHtmlFragment('<b class="x">bold</b> 1 < 2')).toBe("<b>bold</b> 1 &lt; 2");
  });

  it("keeps safe images only", () => {
    expect(sanitizeHtmlFragment('<img src="https://a.test/x.png" alt="X">')).toBe(
      '<img src="https://a.test/x.png" alt="X" loading="lazy">'
    );
    expect(sanitizeHtmlFragment('<img src="javascript:alert(1)">')).toBe("");
  });
});

describe("isSafeUrl", () => {
  it("accepts web, relative and contact URLs", () => {
    expect(isSafeUrl("https://example.com", { allowMailto: false })).toBe(true);
    expect(isSafeUrl("/articles/setup", { allowMailto: false })).toBe(true);
    expect(isSafeUrl("mailto:help@example.com", { allowMailto: true })).toBe(true);
    expect(isSafeUrl("mailto:help@example.com", { allowMailto: false })).toBe(false);
  });

  it("refuses script schemes, even hidden by control characters", () => {
    expect(isSafeUrl("javascript:alert(1)", { allowMailto: true })).toBe(false);
    expect(isSafeUrl("JAVASCRIPT:alert(1)", { allowMailto: true })).toBe(false);
    expect(isSafeUrl("java\tscript:alert(1)", { allowMailto: true })).toBe(false);
    expect(isSafeUrl("data:text/html,x", { allowMailto: true })).toBe(false);
  });
});

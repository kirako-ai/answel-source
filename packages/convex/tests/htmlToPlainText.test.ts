import { describe, expect, it } from "vitest";
import { htmlToPlainText, inboundEmailContent } from "../convex/utils/strings";

describe("htmlToPlainText", () => {
  it("keeps paragraphs and line breaks, removes tags, styles and entities", () => {
    const html = `<html><head><title>x</title><style>.a{}</style></head>
      <body><p>Hello&nbsp;team,</p>
      <p>It&#39;s &quot;broken&quot; &lt;again&gt; &#x2192; see<br/>below.</p>
      <ul><li>one</li><li>two</li></ul><!-- tracking --></body></html>`;
    expect(htmlToPlainText(html)).toBe(
      'Hello team,\n\nIt\'s "broken" <again> → see\nbelow.\n\n- one\n- two'
    );
  });

  it("leaves unknown entities untouched", () => {
    expect(htmlToPlainText("a &unknown; b")).toBe("a &unknown; b");
  });
});

describe("inboundEmailContent", () => {
  it("prefers the text part, then the HTML part as text", () => {
    expect(inboundEmailContent("Plain\r\nbody ", "<p>Html</p>")).toBe("Plain\nbody");
    expect(inboundEmailContent("  ", "<p>Html &amp; more</p>")).toBe("Html & more");
    expect(inboundEmailContent(undefined, undefined)).toBe("");
  });
});

import { codeToTokens, type BundledLanguage, type ThemeRegistration } from "shiki";

/*
 * Code on the home page: highlighted with Shiki at build time (static export), so the page ships
 * plain spans and no highlighter. A sober palette: white and greys, cyan for keywords and keys.
 */
const theme: ThemeRegistration = {
  name: "answel-terminal",
  type: "dark",
  colors: { "editor.background": "#08090a", "editor.foreground": "#a3a3a3" },
  tokenColors: [
    { scope: ["comment", "punctuation.definition.comment"], settings: { foreground: "#8a8a8a" } },
    { scope: ["string", "string.quoted", "markup.inline.raw"], settings: { foreground: "#ededed" } },
    {
      scope: [
        "keyword",
        "storage",
        "storage.type",
        "entity.name.tag",
        "support.type.property-name",
        "meta.object-literal.key",
        "keyword.other.http",
      ],
      settings: { foreground: "#5ce1e6" },
    },
    { scope: ["entity.name.function", "support.function", "entity.name.type", "support.class"], settings: { foreground: "#ffffff" } },
    { scope: ["constant", "constant.numeric", "constant.language"], settings: { foreground: "#9fe9ec" } },
    { scope: ["entity.other.attribute-name", "variable.parameter"], settings: { foreground: "#c9c9c9" } },
    { scope: ["punctuation", "meta.brace"], settings: { foreground: "#8f8f8f" } },
  ],
};

export async function Highlight({
  code,
  lang,
  numbers = true,
}: {
  code: string;
  lang: BundledLanguage | "text";
  numbers?: boolean;
}) {
  const lines =
    lang === "text"
      ? code.split("\n").map((l) => [{ content: l, color: undefined as string | undefined }])
      : (await codeToTokens(code, { lang, theme })).tokens;
  return (
    <pre className={`home-code ${numbers ? "home-code-numbered" : ""}`}>
      <code>
        {lines.map((line, i) => (
          <span key={i} className="home-code-line">
            {line.map((t, j) => (
              <span key={j} style={t.color ? { color: t.color } : undefined}>
                {t.content}
              </span>
            ))}
            {i < lines.length - 1 && "\n"}
          </span>
        ))}
      </code>
    </pre>
  );
}


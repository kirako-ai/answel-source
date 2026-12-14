import { describe, expect, it } from "vitest";
import { resolveWidgetLanguage, toWidgetLanguage } from "@answel/types";
import { createTranslator, pluralKey, translate } from "../i18n";
import { en } from "../i18n/messages/en";
import { fr } from "../i18n/messages/fr";
import { es } from "../i18n/messages/es";
import { de } from "../i18n/messages/de";

const ALL = ["en", "fr", "es", "de"];

describe("resolveWidgetLanguage", () => {
  it("prefers the language forced in the install snippet", () => {
    expect(
      resolveWidgetLanguage({
        forcedLanguage: "de",
        browserLanguages: ["fr-FR"],
        supportedLanguages: ["en", "fr"],
        defaultLanguage: "en",
      })
    ).toBe("de");
  });

  it("ignores a forced language the widget does not speak", () => {
    expect(
      resolveWidgetLanguage({
        forcedLanguage: "it",
        browserLanguages: ["es-MX"],
        supportedLanguages: ALL,
        defaultLanguage: "en",
      })
    ).toBe("es");
  });

  it("takes the first browser language the customer enabled", () => {
    expect(
      resolveWidgetLanguage({
        browserLanguages: ["it-IT", "de-CH", "fr"],
        supportedLanguages: ["en", "fr", "de"],
        defaultLanguage: "en",
      })
    ).toBe("de");
  });

  it("skips a browser language the customer did not enable", () => {
    expect(
      resolveWidgetLanguage({
        browserLanguages: ["de-DE"],
        supportedLanguages: ["en", "fr"],
        defaultLanguage: "fr",
      })
    ).toBe("fr");
  });

  it("falls back to English", () => {
    expect(
      resolveWidgetLanguage({
        browserLanguages: ["ja-JP"],
        supportedLanguages: ["en", "it"],
        defaultLanguage: "it",
      })
    ).toBe("en");
    expect(resolveWidgetLanguage({ browserLanguages: [] })).toBe("en");
  });

  it("reads regional and underscore tags", () => {
    expect(toWidgetLanguage("fr-CA")).toBe("fr");
    expect(toWidgetLanguage("de_AT")).toBe("de");
    expect(toWidgetLanguage("pt-BR")).toBeNull();
  });
});

describe("widget dictionaries", () => {
  it("translate every key, with the same placeholders", () => {
    const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join(",");
    for (const messages of [fr, es, de]) {
      expect(Object.keys(messages).sort()).toEqual(Object.keys(en).sort());
      for (const key of Object.keys(en) as Array<keyof typeof en>) {
        expect(messages[key].trim(), key).not.toBe("");
        expect(placeholders(messages[key]), key).toBe(placeholders(en[key]));
      }
    }
  });

  it("fills placeholders and picks plural forms", () => {
    expect(translate("fr", "attachments.remove", { fileName: "a.pdf" })).toBe("Retirer a.pdf");
    expect(pluralKey("fr", "replyTime.hours", 1)).toBe("replyTime.hours.one");
    expect(pluralKey("en", "replyTime.hours", 2)).toBe("replyTime.hours.other");
    expect(createTranslator("de")("time.yesterday")).toBe("Gestern");
  });
});

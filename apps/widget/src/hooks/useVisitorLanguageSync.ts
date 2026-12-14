import { useEffect } from "react";
import type { Id } from "@answel/convex/dataModel";
import type { WidgetLanguage } from "@answel/types";
import { useWidgetMutation, widgetMutationRef } from "../lib/convex/hooks";

const setVisitorLanguageMutationRef = widgetMutationRef<
  { visitorId: Id<"visitors">; sessionToken?: string; language: string },
  null
>("visitors:setLanguage");

const SAVED_LANGUAGE_STORAGE_KEY = "answel_visitor_language";

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

/**
 * Records on the visitor the language the widget speaks to them (#22), once per browser
 * session and language. A failure is not shown: the widget works the same without it.
 */
export function useVisitorLanguageSync({
  visitorId,
  sessionToken,
  language,
}: {
  visitorId: Id<"visitors"> | null;
  sessionToken: string | null;
  language: WidgetLanguage;
}) {
  const setVisitorLanguage = useWidgetMutation(setVisitorLanguageMutationRef);

  useEffect(() => {
    if (!visitorId || !sessionToken) return;

    const savedKey = `${visitorId}:${language}`;
    const storage = getSessionStorage();
    if (storage?.getItem(SAVED_LANGUAGE_STORAGE_KEY) === savedKey) return;

    setVisitorLanguage({ visitorId, sessionToken, language })
      .then(() => {
        try {
          storage?.setItem(SAVED_LANGUAGE_STORAGE_KEY, savedKey);
        } catch {
          // Storage full or blocked: the language is sent again on the next page.
        }
      })
      .catch((error: unknown) => {
        console.warn("[answel widget] Could not save the visitor language:", error);
      });
  }, [visitorId, sessionToken, language, setVisitorLanguage]);
}

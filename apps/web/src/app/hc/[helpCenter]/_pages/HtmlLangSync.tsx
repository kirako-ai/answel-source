"use client";

import { useEffect } from "react";
import type { HelpCenterLanguage } from "@/lib/helpCenter/messages";

/** Keeps `<html lang>` aligned after client-side language switches in the public help center. */
export function HtmlLangSync({ language }: { language: HelpCenterLanguage }): null {
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  return null;
}

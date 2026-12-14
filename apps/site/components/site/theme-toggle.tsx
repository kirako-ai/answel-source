"use client";
import { useEffect, useState } from "react";
import { useTheme } from "fumadocs-ui/provider/base";

// Light or dark, stored in localStorage.theme by the theme provider the whole site already uses.
export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const dark = !mounted || resolvedTheme !== "light";
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? "light" : "dark")}
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
      className="site-link inline-flex min-h-9 items-center gap-2 rounded-full border border-a-line px-3 font-mono text-[11px] hover:border-a-strong"
    >
      <span aria-hidden="true" className="size-2.5 rounded-full border border-current" style={{ background: dark ? "transparent" : "currentColor" }} />
      {dark ? "Dark" : "Light"}
    </button>
  );
}

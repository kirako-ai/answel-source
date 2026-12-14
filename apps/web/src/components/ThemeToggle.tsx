"use client";

import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { cn } from "@answel/ui";
import {
  THEME_CHANGED_EVENT,
  THEME_STORAGE_KEY,
  applyThemePreference,
  loadThemePreference,
  resolveTheme,
  saveThemePreference,
  type ThemePreference,
} from "@/lib/theme";

function setThemePreference(value: ThemePreference): void {
  saveThemePreference(value, window.localStorage);
  applyThemePreference(value);
  window.dispatchEvent(new Event(THEME_CHANGED_EVENT));
}

/** Switch between light and dark from whatever is shown now (used by the command palette). */
export function toggleLightDarkTheme(): void {
  const current = resolveTheme(
    loadThemePreference(window.localStorage),
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: light)").matches
      : false
  );
  setThemePreference(current === "dark" ? "light" : "dark");
}

const OPTIONS: Array<{
  value: ThemePreference;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { value: "dark", label: "Dark theme", icon: Moon },
  { value: "light", label: "Light theme", icon: Sun },
  { value: "system", label: "Use system theme", icon: Monitor },
];

export function ThemeToggle({ className }: { className?: string }): React.JSX.Element {
  // The init script already applied the stored theme; this state only drives the buttons.
  const [preference, setPreference] = useState<ThemePreference>("dark");

  useEffect(() => {
    const sync = () => setPreference(loadThemePreference(window.localStorage));
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_STORAGE_KEY) {
        sync();
        applyThemePreference(loadThemePreference(window.localStorage));
      }
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(THEME_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(THEME_CHANGED_EVENT, sync);
    };
  }, []);

  useEffect(() => {
    if (preference !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => applyThemePreference("system");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [preference]);

  const choose = (value: ThemePreference) => {
    setPreference(value);
    setThemePreference(value);
  };

  return (
    <div
      role="group"
      aria-label="Theme"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5",
        className
      )}
      data-testid="theme-toggle"
    >
      {OPTIONS.map(({ value, label, icon: Icon }) => {
        const selected = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-label={label}
            aria-pressed={selected}
            title={label}
            onClick={() => choose(value)}
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-md border transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring motion-reduce:transition-none",
              selected
                ? "border-border/80 bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
            data-testid={`theme-toggle-${value}`}
          >
            <Icon className="h-3.5 w-3.5" />
          </button>
        );
      })}
    </div>
  );
}

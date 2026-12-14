"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Input, cn } from "@answel/ui";
import {
  Bell,
  Building2,
  Code2,
  CreditCard,
  Database,
  Mail,
  MessageSquare,
  Plug,
  ScrollText,
  Shield,
  Sparkles,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  SETTINGS_CATEGORY_LABELS,
  type CoreSettingsSectionId,
  type SettingsCategoryId,
  type SettingsSectionConfig,
  type SettingsSectionId,
} from "./settingsSections";

const SECTION_ICONS: Record<CoreSettingsSectionId, LucideIcon> = {
  workspace: Building2,
  "team-members": Users,
  billing: CreditCard,
  "data-privacy": Database,
  messenger: MessageSquare,
  email: Mail,
  security: Shield,
  "audit-logs": ScrollText,
  notifications: Bell,
};

interface SettingsSectionNavProps {
  sections: SettingsSectionConfig[];
  expandedSectionId: SettingsSectionId | null;
  onOpenSection: (sectionId: SettingsSectionConfig["id"]) => void;
}

export function SettingsSectionNav({
  sections,
  expandedSectionId,
  onOpenSection,
}: SettingsSectionNavProps): React.JSX.Element {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();

  const visible = useMemo(
    () =>
      sections.filter((section) => {
        if (!needle) return true;
        return (
          section.label.toLowerCase().includes(needle) ||
          section.description.toLowerCase().includes(needle) ||
          section.keywords.some((keyword) => keyword.includes(needle))
        );
      }),
    [needle, sections]
  );

  const categories = (Object.keys(SETTINGS_CATEGORY_LABELS) as SettingsCategoryId[])
    .map((category) => ({
      category,
      sections: visible.filter((section) => section.category === category),
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <nav
      aria-label="Settings sections"
      className="w-full shrink-0 self-start lg:sticky lg:top-8 lg:w-60"
      data-testid="settings-section-nav"
    >
      <div className="flex flex-col gap-4">
        <Input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search settings..."
          aria-label="Search settings"
          className="h-9"
        />
        {categories.length === 0 ? (
          <p className="px-2.5 text-xs text-muted-foreground">No matching settings.</p>
        ) : (
          categories.map((group) => (
            <div key={group.category} className="flex flex-col gap-0.5">
              <span className="label-mono px-2.5 pb-1.5 text-muted-foreground">
                {SETTINGS_CATEGORY_LABELS[group.category]}
              </span>
              {group.sections.map((section) => {
                const isActive = expandedSectionId === section.id;
                const Icon = SECTION_ICONS[section.id] ?? Building2;
                return (
                  <button
                    key={section.id}
                    type="button"
                    onClick={() => onOpenSection(section.id)}
                    aria-current={isActive ? "true" : undefined}
                    className={cn(
                      "relative flex w-full items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[13px] transition-colors",
                      isActive
                        ? "border-border/80 bg-surface-2 text-foreground shadow-[inset_0_1px_0_var(--card-highlight)]"
                        : "border-transparent text-muted-foreground hover:bg-surface-2/60 hover:text-foreground"
                    )}
                    data-testid={`settings-nav-link-${section.id}`}
                  >
                    {isActive ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1/2 h-4 w-[2px] -translate-y-1/2 rounded-full bg-primary shadow-[var(--glow-tab)]"
                      />
                    ) : null}
                    <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{section.label}</span>
                  </button>
                );
              })}
            </div>
          ))
        )}
        <div className="rounded-xl border border-border p-3">
          <p className="label-mono px-1.5 pb-2 text-muted-foreground">Dedicated hubs</p>
          <Link
            href="/ai-agent"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
            AI Agent
          </Link>
          <Link
            href="/developers"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Code2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            Developers
          </Link>
          <Link
            href="/developers?tab=mcp"
            className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground"
          >
            <Plug className="h-4 w-4 shrink-0" aria-hidden="true" />
            MCP & Apps
          </Link>
        </div>
      </div>
    </nav>
  );
}

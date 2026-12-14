"use client";

import {
  SETTINGS_CATEGORY_LABELS,
  type SettingsCategoryId,
  type SettingsSectionConfig,
  type SettingsSectionId,
} from "./settingsSections";

interface SettingsSectionNavProps {
  sections: SettingsSectionConfig[];
  expandedSectionId: SettingsSectionId | null;
  onOpenSection: (sectionId: SettingsSectionId) => void;
}

// Secondary navigation of the settings page (maquette #51): sections grouped by category, each
// link opens its section below.
export function SettingsSectionNav({
  sections,
  expandedSectionId,
  onOpenSection,
}: SettingsSectionNavProps): React.JSX.Element {
  const categories = (Object.keys(SETTINGS_CATEGORY_LABELS) as SettingsCategoryId[])
    .map((category) => ({
      category,
      sections: sections.filter((section) => section.category === category),
    }))
    .filter((group) => group.sections.length > 0);

  return (
    <nav
      aria-label="Settings sections"
      className="hidden w-52 shrink-0 self-start lg:sticky lg:top-8 lg:block"
      data-testid="settings-section-nav"
    >
      <div className="flex flex-col gap-4">
        {categories.map((group) => (
          <div key={group.category} className="flex flex-col gap-0.5">
            <span className="label-mono px-2.5 pb-1.5 text-muted-foreground">
              {SETTINGS_CATEGORY_LABELS[group.category]}
            </span>
            {group.sections.map((section) => {
              const isActive = expandedSectionId === section.id;
              return (
                <button
                  key={section.id}
                  type="button"
                  onClick={() => onOpenSection(section.id)}
                  aria-current={isActive ? "true" : undefined}
                  className={`rounded-lg px-2.5 py-1.5 text-left text-[13px] transition-colors ${
                    isActive
                      ? "bg-surface-2 text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                  data-testid={`settings-nav-link-${section.id}`}
                >
                  {section.label}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </nav>
  );
}

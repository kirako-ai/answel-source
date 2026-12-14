"use client";

import type { Id } from "@answel/convex/dataModel";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import { SeriesEntryTriggersEditor } from "./SeriesEntryTriggersEditor";
import { describeRuleProblems, type TriggerDraft } from "./seriesTriggers";

export type SeriesRuleKey = "entryRules" | "exitRules" | "goalRules";

export const SERIES_RULE_LABELS: Record<SeriesRuleKey, string> = {
  entryRules: "Entry rules",
  exitRules: "Exit rules",
  goalRules: "Goal",
};

const RULE_SECTIONS: {
  key: SeriesRuleKey;
  title: string;
  help: string;
  toggleLabel: string;
}[] = [
  {
    key: "entryRules",
    title: "Who can enter",
    help: "Checked when a trigger fires. A contact enters a series only once.",
    toggleLabel: "Only contacts who match these rules",
  },
  {
    key: "exitRules",
    title: "Exit",
    help: "Checked as the contact moves through the series. A contact who matches leaves it.",
    toggleLabel: "Remove contacts who match these rules",
  },
  {
    key: "goalRules",
    title: "Goal",
    help: "Checked as the contact moves through the series. A contact who matches has reached the goal and stops.",
    toggleLabel: "Stop when contacts reach this goal",
  },
];

interface SeriesSettingsPanelProps {
  triggers: TriggerDraft[];
  onTriggersChange: (triggers: TriggerDraft[]) => void;
  triggerErrors: Record<string, string>;
  rules: Record<SeriesRuleKey, AudienceRule | null>;
  onRuleChange: (key: SeriesRuleKey, rule: AudienceRule | null) => void;
  /** Errors are shown once the user tried to save. */
  showErrors: boolean;
  eventNames: string[];
  workspaceId?: Id<"workspaces">;
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h4 className="font-mono text-xs font-medium uppercase tracking-wider text-gray-500">
      {children}
    </h4>
  );
}

export function SeriesSettingsPanel({
  triggers,
  onTriggersChange,
  triggerErrors,
  rules,
  onRuleChange,
  showErrors,
  eventNames,
  workspaceId,
}: SeriesSettingsPanelProps): React.JSX.Element {
  return (
    <div className="space-y-6" data-testid="series-settings">
      <div>
        <h3 className="font-medium">Series settings</h3>
        <p className="text-sm text-gray-500">
          When contacts enter the series, and when they leave it. Saved with the Save button.
        </p>
      </div>

      <section className="space-y-2">
        <SectionTitle>Entry triggers</SectionTitle>
        <p className="text-xs text-gray-500">
          A contact enters when one of these happens. Contacts are not enrolled when you activate
          the series, only on a trigger.
        </p>
        <SeriesEntryTriggersEditor
          triggers={triggers}
          onChange={onTriggersChange}
          errors={showErrors ? triggerErrors : {}}
          eventNames={eventNames}
        />
      </section>

      {RULE_SECTIONS.map((section) => {
        const problems = showErrors
          ? describeRuleProblems(rules[section.key], SERIES_RULE_LABELS[section.key])
          : [];
        return (
          <section key={section.key} className="space-y-2" data-testid={`series-${section.key}`}>
            <SectionTitle>{section.title}</SectionTitle>
            <p className="text-xs text-gray-500">{section.help}</p>
            <AudienceRuleBuilder
              value={rules[section.key]}
              onChange={(rule) => onRuleChange(section.key, rule)}
              eventNames={eventNames}
              workspaceId={workspaceId}
              toggleLabel={section.toggleLabel}
            />
            {problems.map((problem) => (
              <p key={problem} className="text-xs text-red-700" role="alert">
                {problem}
              </p>
            ))}
          </section>
        );
      })}
    </div>
  );
}

"use client";

import { Input } from "@answel/ui";
import { AudienceRuleBuilder, type AudienceRule } from "@/components/AudienceRuleBuilder";
import type { Id } from "@answel/convex/dataModel";
import {
  type SurveyFrequency,
  type SurveyScheduling,
  type SurveyTriggers,
} from "./surveyEditorTypes";

interface SurveyTargetingTabProps {
  workspaceId?: Id<"workspaces">;
  audienceRules: AudienceRule | null;
  setAudienceRules: (rules: AudienceRule | null) => void;
  triggers: SurveyTriggers;
  setTriggers: (triggers: SurveyTriggers) => void;
  frequency: SurveyFrequency;
  setFrequency: (frequency: SurveyFrequency) => void;
  scheduling: SurveyScheduling;
  setScheduling: (scheduling: SurveyScheduling) => void;
  onDirty: () => void;
}

export function SurveyTargetingTab({
  workspaceId,
  audienceRules,
  setAudienceRules,
  triggers,
  setTriggers,
  frequency,
  setFrequency,
  scheduling,
  setScheduling,
  onDirty,
}: SurveyTargetingTabProps): React.JSX.Element {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-4 block text-sm font-medium text-foreground">Audience</label>
        <AudienceRuleBuilder
          value={audienceRules}
          onChange={(rules: AudienceRule | null) => {
            setAudienceRules(rules);
            onDirty();
          }}
          workspaceId={workspaceId}
        />
      </div>

      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-4 block text-sm font-medium text-foreground">Trigger</label>
        <div className="space-y-4">
          <select
            value={triggers.type}
            onChange={(event) => {
              setTriggers({ ...triggers, type: event.target.value as SurveyTriggers["type"] });
              onDirty();
            }}
            className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            <option value="immediate">Show immediately</option>
            <option value="page_visit">On page visit</option>
            <option value="time_on_page">After time on page</option>
            <option value="event">On event</option>
          </select>

          {triggers.type === "page_visit" && (
            <div className="space-y-2">
              <Input
                placeholder="Page URL"
                value={triggers.pageUrl || ""}
                onChange={(event) => {
                  setTriggers({ ...triggers, pageUrl: event.target.value });
                  onDirty();
                }}
              />
              <select
                value={triggers.pageUrlMatch || "contains"}
                onChange={(event) => {
                  setTriggers({
                    ...triggers,
                    pageUrlMatch: event.target.value as NonNullable<SurveyTriggers["pageUrlMatch"]>,
                  });
                  onDirty();
                }}
                className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="exact">Exact match</option>
                <option value="contains">Contains</option>
                <option value="regex">Regex</option>
              </select>
            </div>
          )}

          {triggers.type === "time_on_page" && (
            <div>
              <label className="mb-1 block text-sm text-muted-foreground">Delay (seconds)</label>
              <Input
                type="number"
                value={triggers.delaySeconds || 0}
                onChange={(event) => {
                  setTriggers({ ...triggers, delaySeconds: parseInt(event.target.value) });
                  onDirty();
                }}
                min={0}
              />
            </div>
          )}

          {triggers.type === "event" && (
            <Input
              placeholder="Event name"
              value={triggers.eventName || ""}
              onChange={(event) => {
                setTriggers({ ...triggers, eventName: event.target.value });
                onDirty();
              }}
            />
          )}
        </div>
      </div>

      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-4 block text-sm font-medium text-foreground">Frequency</label>
        <select
          value={frequency}
          onChange={(event) => {
            setFrequency(event.target.value as SurveyFrequency);
            onDirty();
          }}
          className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        >
          <option value="once">Show once</option>
          <option value="until_completed">Show until completed</option>
        </select>
      </div>

      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-4 block text-sm font-medium text-foreground">Scheduling</label>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">Start Date (optional)</label>
            <Input
              type="datetime-local"
              value={scheduling.startDate ? new Date(scheduling.startDate).toISOString().slice(0, 16) : ""}
              onChange={(event) => {
                setScheduling({
                  ...scheduling,
                  startDate: event.target.value ? new Date(event.target.value).getTime() : undefined,
                });
                onDirty();
              }}
            />
          </div>
          <div>
            <label className="mb-1 block text-sm text-muted-foreground">End Date (optional)</label>
            <Input
              type="datetime-local"
              value={scheduling.endDate ? new Date(scheduling.endDate).toISOString().slice(0, 16) : ""}
              onChange={(event) => {
                setScheduling({
                  ...scheduling,
                  endDate: event.target.value ? new Date(event.target.value).getTime() : undefined,
                });
                onDirty();
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";

import { Textarea } from "@answel/ui";

interface SurveySettingsTabProps {
  format: "small" | "large";
  showProgressBar: boolean;
  setShowProgressBar: (value: boolean) => void;
  showDismissButton: boolean;
  setShowDismissButton: (value: boolean) => void;
  description: string;
  setDescription: (value: string) => void;
  onDirty: () => void;
}

export function SurveySettingsTab({
  format,
  showProgressBar,
  setShowProgressBar,
  showDismissButton,
  setShowDismissButton,
  description,
  setDescription,
  onDirty,
}: SurveySettingsTabProps): React.JSX.Element {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-4 block text-sm font-medium text-foreground">Display Options</label>
        <div className="space-y-3">
          {format === "large" && (
            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={showProgressBar}
                onChange={(event) => {
                  setShowProgressBar(event.target.checked);
                  onDirty();
                }}
              />
              <span className="text-sm text-foreground">Show progress bar</span>
            </label>
          )}
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              className="h-4 w-4 accent-primary"
              checked={showDismissButton}
              onChange={(event) => {
                setShowDismissButton(event.target.checked);
                onDirty();
              }}
            />
            <span className="text-sm text-foreground">Show dismiss button</span>
          </label>
        </div>
      </div>

      <div className="terminal-card rounded-2xl border border-border bg-surface p-4">
        <label className="mb-2 block text-sm font-medium text-foreground">Description</label>
        <Textarea
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            onDirty();
          }}
          placeholder="Internal description for this survey"
          rows={3}
        />
      </div>
    </div>
  );
}

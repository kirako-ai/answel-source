import type { FormEvent } from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Textarea,
} from "@answel/ui";
import {
  getFragileSelectorWarnings,
  getRouteConsistencyWarning,
  getSelectorQuality,
  stepTypeOptions,
  type AdvanceOn,
  type Position,
  type Size,
  type StepFormData,
  type TourEditorStep,
} from "./tourEditorTypes";
import { TourStepTypeIcon } from "./TourStepTypeIcon";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

type TourStepModalProps = {
  isOpen: boolean;
  editingStepId: TourEditorStep["_id"] | null;
  stepFormData: StepFormData;
  targetingPageUrl: string;
  onClose: () => void;
  onStepFormDataChange: (value: StepFormData) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

export function TourStepModal({
  isOpen,
  editingStepId,
  stepFormData,
  targetingPageUrl,
  onClose,
  onStepFormDataChange,
  onSubmit,
}: TourStepModalProps) {
  const selectorQuality = getSelectorQuality(stepFormData.elementSelector);
  const fragileSelectorWarnings = getFragileSelectorWarnings(stepFormData.elementSelector);
  const routeConsistencyWarning = getRouteConsistencyWarning(
    stepFormData.routePath,
    targetingPageUrl
  );

  const updateField = <K extends keyof StepFormData>(field: K, value: StepFormData[K]) => {
    onStepFormDataChange({
      ...stepFormData,
      [field]: value,
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{editingStepId ? "Edit Step" : "Add Step"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid gap-4">
          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">Step Type</label>
            <div className="flex flex-wrap gap-2">
              {stepTypeOptions.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => updateField("type", type)}
                  className={`flex items-center gap-2 rounded-lg border px-4 py-2 text-sm transition-colors ${
                    stepFormData.type === type
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-muted-foreground hover:bg-surface-2 hover:text-foreground"
                  }`}
                >
                  <TourStepTypeIcon type={type} />
                  <span className="capitalize">{type}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">Title (optional)</label>
            <Input
              value={stepFormData.title}
              onChange={(e) => updateField("title", e.target.value)}
              placeholder="Welcome to the dashboard"
            />
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">Content</label>
            <Textarea
              value={stepFormData.content}
              onChange={(e) => updateField("content", e.target.value)}
              placeholder="Describe what the user should do or learn..."
              rows={4}
              required
            />
          </div>

          {(stepFormData.type === "pointer" || stepFormData.type === "video") && (
            <>
              <div className="grid gap-1.5">
                <label className="text-sm font-medium text-foreground">Element Selector</label>
                <Input
                  data-testid="tour-step-selector-input"
                  value={stepFormData.elementSelector}
                  onChange={(e) => updateField("elementSelector", e.target.value)}
                  placeholder="#my-button or .nav-item"
                  className="font-mono"
                />
                <p className="text-xs text-muted-foreground">
                  CSS selector for the element to highlight
                </p>
                {selectorQuality && (
                  <p
                    className="text-xs text-muted-foreground"
                    data-testid="tour-step-selector-quality"
                  >
                    Selector quality: {selectorQuality.grade} ({selectorQuality.score})
                  </p>
                )}
                {fragileSelectorWarnings.map((warning) => (
                  <p
                    key={warning}
                    className="text-xs text-status-snoozed"
                    data-testid="tour-step-selector-fragile-warning"
                  >
                    {warning}
                  </p>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-foreground">Position</label>
                  <select
                    value={stepFormData.position}
                    onChange={(e) => updateField("position", e.target.value as Position)}
                    className={SELECT_CLASS}
                  >
                    <option value="auto">Auto</option>
                    <option value="left">Left</option>
                    <option value="right">Right</option>
                    <option value="above">Above</option>
                    <option value="below">Below</option>
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <label className="text-sm font-medium text-foreground">Size</label>
                  <select
                    value={stepFormData.size}
                    onChange={(e) => updateField("size", e.target.value as Size)}
                    className={SELECT_CLASS}
                  >
                    <option value="small">Small</option>
                    <option value="large">Large</option>
                  </select>
                </div>
              </div>
            </>
          )}

          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">
              Step Route / URL (optional)
            </label>
            <Input
              data-testid="tour-step-route-input"
              value={stepFormData.routePath}
              onChange={(e) => updateField("routePath", e.target.value)}
              placeholder="/dashboard/settings or https://example.com/dashboard/settings"
              className="font-mono"
            />
            <p className="text-xs text-muted-foreground">
              Use this when a step should resume on a different page.
            </p>
            {routeConsistencyWarning && (
              <p className="text-xs text-status-snoozed" data-testid="tour-step-route-warning">
                {routeConsistencyWarning}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">Advance On</label>
            <select
              value={stepFormData.advanceOn}
              onChange={(e) => updateField("advanceOn", e.target.value as AdvanceOn)}
              className={SELECT_CLASS}
            >
              <option value="click">Click Next button</option>
              <option value="elementClick">Click the highlighted element</option>
              <option value="fieldFill">Fill in the field</option>
            </select>
            {(stepFormData.advanceOn === "elementClick" ||
              stepFormData.advanceOn === "fieldFill") && (
              <p className="text-xs text-primary" data-testid="tour-step-advance-guidance">
                {stepFormData.advanceOn === "elementClick"
                  ? "Users must click the targeted element to continue."
                  : "Users must fill the targeted field to continue."}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <label className="text-sm font-medium text-foreground">
              Custom Button Text (optional)
            </label>
            <Input
              value={stepFormData.customButtonText}
              onChange={(e) => updateField("customButtonText", e.target.value)}
              placeholder="Got it!"
            />
          </div>

          {(stepFormData.type === "post" || stepFormData.type === "video") && (
            <div className="grid gap-1.5">
              <label className="text-sm font-medium text-foreground">Media URL (optional)</label>
              <Input
                value={stepFormData.mediaUrl}
                onChange={(e) => updateField("mediaUrl", e.target.value)}
                placeholder="https://example.com/image.png"
              />
              <select
                value={stepFormData.mediaType}
                onChange={(e) =>
                  updateField("mediaType", e.target.value as StepFormData["mediaType"])
                }
                className={SELECT_CLASS}
              >
                <option value="">No media</option>
                <option value="image">Image</option>
                <option value="video">Video</option>
              </select>
              {stepFormData.type === "video" && stepFormData.mediaUrl.trim() && (
                <p className="text-xs text-primary" data-testid="tour-step-media-guidance">
                  Preview note: keep video steps concise and test load time on slower pages.
                </p>
              )}
            </div>
          )}

          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit">{editingStepId ? "Save Changes" : "Add Step"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

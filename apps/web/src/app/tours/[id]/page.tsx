"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { appConfirm } from "@/lib/appConfirm";
import { Alert, AlertDescription, Badge, Button, Card, Input } from "@answel/ui";
import {
  ArrowLeft,
  Save,
  Play,
  Pause,
  Settings,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { PermissionGate } from "@/components/PermissionGate";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";
import { TourEditorSettingsPanel } from "./TourEditorSettingsPanel";
import { TourEditorStepsPanel } from "./TourEditorStepsPanel";
import { TourStepModal } from "./TourStepModal";
import { useTourEditorConvex } from "../hooks/useToursConvex";
import {
  createDefaultStepData,
  getNormalizedStepSaveData,
  toStepFormData,
  type StepFormData,
  type TourDisplayMode,
  type TourEditorStep,
} from "./tourEditorTypes";
import { getErrorMessage } from "@answel/web-shared";

function TourEditorContent() {
  const params = useParams();
  const tourId = params.id as Id<"tours">;

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [targetingPageUrl, setTargetingPageUrl] = useState("");
  const [displayMode, setDisplayMode] = useState<TourDisplayMode>("first_time_only");
  const [priority, setPriority] = useState(0);
  const [buttonColor, setButtonColor] = useState("#0a0a0a");
  const [showConfetti, setShowConfetti] = useState(true);
  const [allowSnooze, setAllowSnooze] = useState(true);
  const [allowRestart, setAllowRestart] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [activeTab, setActiveTab] = useState<"steps" | "settings">("steps");
  const [editingStepId, setEditingStepId] = useState<Id<"tourSteps"> | null>(null);
  const [stepFormData, setStepFormData] = useState<StepFormData>(() => createDefaultStepData());
  const [isStepModalOpen, setIsStepModalOpen] = useState(false);
  const [audienceRules, setAudienceRules] = useState<AudienceRule | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { user, isLoading: authLoading } = useAuth();
  const canQueryTourData = !authLoading && !!user;
  const {
    activateTour,
    createAuthoringSession,
    createStep,
    deactivateTour,
    deleteStep,
    eventNames,
    reorderSteps,
    steps,
    tour,
    updateStep,
    updateTour,
  } = useTourEditorConvex(tourId, canQueryTourData);

  useEffect(() => {
    if (tour) {
      setName(tour.name);
      setDescription(tour.description || "");
      setTargetingPageUrl(tour.targetingRules?.pageUrl || "");
      setDisplayMode(tour.displayMode ?? "first_time_only");
      setPriority(tour.priority ?? 0);
      setButtonColor(tour.buttonColor || "#0a0a0a");
      setShowConfetti(tour.showConfetti ?? true);
      setAllowSnooze(tour.allowSnooze ?? true);
      setAllowRestart(tour.allowRestart ?? true);
      setAudienceRules((tour.audienceRules as AudienceRule | null) ?? null);
    }
  }, [tour]);

  const handleSave = async () => {
    if (!tourId) return;
    setIsSaving(true);
    try {
      await updateTour({
        id: tourId,
        name,
        description: description || undefined,
        // Null removes the page rule or the audience.
        targetingRules: targetingPageUrl ? { pageUrl: targetingPageUrl } : null,
        audienceRules,
        displayMode,
        priority,
        buttonColor,
        showConfetti,
        allowSnooze,
        allowRestart,
      });
      setHasChanges(false);
    } catch (error) {
      console.error("Failed to save tour:", error);
      setActionError(getErrorMessage(error, "Failed to save tour"));
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!tour) return;
    if (tour.status === "active") {
      await deactivateTour({ id: tourId });
    } else {
      await activateTour({ id: tourId });
    }
  };

  const handleOpenStepModal = (step?: TourEditorStep) => {
    setEditingStepId(step?._id ?? null);
    setStepFormData(toStepFormData(step));
    setIsStepModalOpen(true);
  };

  const handleCloseStepModal = () => {
    setIsStepModalOpen(false);
    setEditingStepId(null);
    setStepFormData(createDefaultStepData());
  };

  const handleSaveStep = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    const { normalizedSelector, normalizedRoutePath, selectorQuality, validationError } =
      getNormalizedStepSaveData(stepFormData);

    if (validationError) {
      setActionError(validationError);
      return;
    }

    try {
      if (editingStepId) {
        await updateStep({
          id: editingStepId,
          type: stepFormData.type,
          title: stepFormData.title || undefined,
          content: stepFormData.content,
          elementSelector: normalizedSelector || undefined,
          routePath: normalizedRoutePath,
          selectorQuality,
          position: stepFormData.position,
          size: stepFormData.size,
          advanceOn: stepFormData.advanceOn,
          customButtonText: stepFormData.customButtonText || undefined,
          mediaUrl: stepFormData.mediaUrl || undefined,
          mediaType: stepFormData.mediaType || undefined,
        });
      } else {
        await createStep({
          tourId,
          type: stepFormData.type,
          title: stepFormData.title || undefined,
          content: stepFormData.content,
          elementSelector: normalizedSelector || undefined,
          routePath: normalizedRoutePath || undefined,
          selectorQuality,
          position: stepFormData.position,
          size: stepFormData.size,
          advanceOn: stepFormData.advanceOn,
          customButtonText: stepFormData.customButtonText || undefined,
          mediaUrl: stepFormData.mediaUrl || undefined,
          mediaType: stepFormData.mediaType || undefined,
        });
      }
      handleCloseStepModal();
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to save step"));
    }
  };

  const handleDeleteStep = async (stepId: Id<"tourSteps">) => {
    if (await appConfirm("Are you sure you want to delete this step?")) {
      await deleteStep({ id: stepId });
    }
  };

  const handleMoveStep = async (stepId: Id<"tourSteps">, direction: "up" | "down") => {
    if (!steps) return;
    const currentIndex = steps.findIndex((s: TourEditorStep) => s._id === stepId);
    if (currentIndex === -1) return;

    const newIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
    if (newIndex < 0 || newIndex >= steps.length) return;

    const newOrder = [...steps.map((s: TourEditorStep) => s._id)];
    [newOrder[currentIndex], newOrder[newIndex]] = [newOrder[newIndex], newOrder[currentIndex]];

    await reorderSteps({ tourId, stepIds: newOrder });
  };

  const handleEditOnSite = async (stepId?: Id<"tourSteps">) => {
    setActionError(null);
    if (!user || !targetingPageUrl) {
      setActionError("Please set a target page URL in Settings first");
      setActiveTab("settings");
      return;
    }

    try {
      const { token } = await createAuthoringSession({
        tourId,
        stepId,
        targetUrl: targetingPageUrl,
      });

      const separator = targetingPageUrl.includes("?") ? "&" : "?";
      const authoringUrl = `${targetingPageUrl}${separator}answel_authoring=${token}`;
      window.open(authoringUrl, "_blank");
    } catch (error) {
      setActionError(getErrorMessage(error, "Failed to start authoring session"));
    }
  };

  if (!tour) {
    return (
      <div className="flex items-center justify-center h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-10 border-b border-border bg-background/85 backdrop-blur">
        <div className="container mx-auto flex items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/tours">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Back
              </Button>
            </Link>
            <div className="flex min-w-0 items-center gap-2">
              <span className="truncate text-base font-medium tracking-[-0.01em]">
                {name || tour.name}
              </span>
              <Badge variant="status" dotColor={tour.status === "active" ? "open" : "neutral"}>
                {tour.status}
              </Badge>
              {hasChanges && <span className="label-mono text-status-snoozed">Unsaved changes</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleToggleStatus}>
              {tour.status === "active" ? (
                <>
                  <Pause className="h-4 w-4 mr-2" />
                  Deactivate
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Activate
                </>
              )}
            </Button>
            <Button size="sm" onClick={handleSave} disabled={isSaving || !hasChanges}>
              <Save className="h-4 w-4 mr-2" />
              {isSaving ? "Saving..." : "Save"}
            </Button>
          </div>
        </div>
      </header>

      <main className="container mx-auto max-w-5xl px-4 py-8">
        {actionError && (
          <Alert
            variant="destructive"
            data-testid="tour-action-error"
            className="mb-6 flex items-start justify-between gap-3"
          >
            <AlertDescription className="text-foreground">{actionError}</AlertDescription>
            <Button
              variant="ghost"
              size="sm"
              aria-label="Dismiss error"
              onClick={() => setActionError(null)}
            >
              <X className="h-4 w-4" />
            </Button>
          </Alert>
        )}

        <Card className="mb-6 p-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="label-mono mb-2 block text-muted-foreground">Tour Name</label>
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setHasChanges(true);
                }}
                placeholder="Welcome Tour"
              />
            </div>
            <div>
              <label className="label-mono mb-2 block text-muted-foreground">Description</label>
              <Input
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  setHasChanges(true);
                }}
                placeholder="A brief description of this tour"
              />
            </div>
          </div>
        </Card>

        <div className="mb-4 flex gap-2">
          <Button
            variant={activeTab === "steps" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("steps")}
          >
            Steps ({steps?.length || 0})
          </Button>
          <Button
            variant={activeTab === "settings" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("settings")}
          >
            <Settings className="h-4 w-4 mr-2" />
            Settings
          </Button>
        </div>

        {activeTab === "steps" ? (
          <TourEditorStepsPanel
            steps={steps ?? []}
            onAddStep={() => handleOpenStepModal()}
            onDeleteStep={handleDeleteStep}
            onEditOnSite={handleEditOnSite}
            onEditStep={handleOpenStepModal}
            onMoveStep={handleMoveStep}
          />
        ) : (
          <TourEditorSettingsPanel
            targetingPageUrl={targetingPageUrl}
            onTargetingPageUrlChange={(value) => {
              setTargetingPageUrl(value);
              setHasChanges(true);
            }}
            audienceRules={audienceRules}
            onAudienceRulesChange={(value) => {
              setAudienceRules(value);
              setHasChanges(true);
            }}
            eventNames={eventNames ?? []}
            workspaceId={tour.workspaceId}
            buttonColor={buttonColor}
            onButtonColorChange={(value) => {
              setButtonColor(value);
              setHasChanges(true);
            }}
            displayMode={displayMode}
            onDisplayModeChange={(value) => {
              setDisplayMode(value);
              setHasChanges(true);
            }}
            priority={priority}
            onPriorityChange={(value) => {
              setPriority(value);
              setHasChanges(true);
            }}
            showConfetti={showConfetti}
            onShowConfettiChange={(value) => {
              setShowConfetti(value);
              setHasChanges(true);
            }}
            allowSnooze={allowSnooze}
            onAllowSnoozeChange={(value) => {
              setAllowSnooze(value);
              setHasChanges(true);
            }}
            allowRestart={allowRestart}
            onAllowRestartChange={(value) => {
              setAllowRestart(value);
              setHasChanges(true);
            }}
          />
        )}
      </main>

      <TourStepModal
        isOpen={isStepModalOpen}
        editingStepId={editingStepId}
        stepFormData={stepFormData}
        targetingPageUrl={targetingPageUrl}
        onClose={handleCloseStepModal}
        onStepFormDataChange={setStepFormData}
        onSubmit={handleSaveStep}
      />
    </div>
  );
}

export default function TourEditorPage() {
  return (
    <PermissionGate permission="tours.manage" feature="tours">
      <TourEditorContent />
    </PermissionGate>
  );
}

"use client";

import { useState, useEffect } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { AppLayout } from "@/components/AppLayout";
import { PermissionGate } from "@/components/PermissionGate";
import { Alert, AlertDescription, Badge, Button, Input } from "@answel/ui";
import type { AudienceRule } from "@/components/AudienceRuleBuilder";
import { toAudienceRule } from "@/lib/audienceRules";
import {
  ArrowLeft,
  Plus,
  Save,
  Play,
  Pause,
  BarChart3,
  Settings,
  Eye,
} from "lucide-react";
import Link from "next/link";
import type { Id } from "@answel/convex/dataModel";
import { SurveyBuilderTab } from "./SurveyBuilderTab";
import { SurveyTargetingTab } from "./SurveyTargetingTab";
import { SurveySettingsTab } from "./SurveySettingsTab";
import { SurveyAnalyticsTab } from "./SurveyAnalyticsTab";
import { useSurveyBuilderConvex } from "../hooks/useSurveysConvex";
import {
  type Question,
  type SurveyEditorTab,
  type SurveyFrequency,
  type SurveyScheduling,
  type SurveyTriggers,
} from "./surveyEditorTypes";
import { useSurveyQuestionEditor } from "./useSurveyQuestionEditor";
import { getErrorMessage } from "@answel/web-shared";

function SurveyBuilderContent() {
  const params = useParams();
  const { activeWorkspace } = useAuth();
  const surveyId = params.id as Id<"surveys">;
  const { activateSurvey, pauseSurvey, survey, updateSurvey } = useSurveyBuilderConvex(surveyId);

  const [activeTab, setActiveTab] = useState<SurveyEditorTab>("builder");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<"small" | "large">("small");
  const [introStep, setIntroStep] = useState<{
    title: string;
    description?: string;
    buttonText?: string;
  } | null>(null);
  const [thankYouStep, setThankYouStep] = useState<{
    title: string;
    description?: string;
    buttonText?: string;
  } | null>(null);
  const [showProgressBar, setShowProgressBar] = useState(true);
  const [showDismissButton, setShowDismissButton] = useState(true);
  const [audienceRules, setAudienceRules] = useState<AudienceRule | null>(null);
  const [triggers, setTriggers] = useState<SurveyTriggers>({ type: "immediate" });
  const [frequency, setFrequency] = useState<SurveyFrequency>("once");
  const [scheduling, setScheduling] = useState<SurveyScheduling>({});
  const [hasChanges, setHasChanges] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const questionEditor = useSurveyQuestionEditor({
    onDirty: () => {
      setHasChanges(true);
    },
  });
  const { setQuestions, setExpandedQuestion } = questionEditor;

  useEffect(() => {
    if (survey) {
      setName(survey.name);
      setDescription(survey.description || "");
      setFormat(survey.format);
      setQuestions(survey.questions as Question[]);
      setExpandedQuestion(null);
      setIntroStep(survey.introStep || null);
      setThankYouStep(survey.thankYouStep || null);
      setShowProgressBar(survey.showProgressBar ?? true);
      setShowDismissButton(survey.showDismissButton ?? true);
      setAudienceRules(toAudienceRule(survey.audienceRules));
      setTriggers(survey.triggers || { type: "immediate" });
      setFrequency(survey.frequency || "once");
      setScheduling(survey.scheduling || {});
    }
  }, [setExpandedQuestion, setQuestions, survey]);

  const handleSave = async () => {
    setSaveError(null);
    try {
      await updateSurvey({
        id: surveyId,
        name,
        description: description || undefined,
        format,
        questions: questionEditor.questions,
        introStep: introStep || undefined,
        thankYouStep: thankYouStep || undefined,
        showProgressBar,
        showDismissButton,
        // Null removes the targeting.
        audienceRules,
        triggers,
        frequency,
        scheduling: Object.keys(scheduling).length > 0 ? scheduling : undefined,
      });
      setHasChanges(false);
    } catch (error) {
      setSaveError(getErrorMessage(error, "Failed to save survey"));
    }
  };

  const handleToggleStatus = async () => {
    setStatusError(null);

    if (survey?.status !== "active" && questionEditor.questions.length === 0) {
      setStatusError("Add at least one question before activating this survey.");
      return;
    }

    try {
      if (survey?.status === "active") {
        await pauseSurvey({ id: surveyId });
      } else {
        await activateSurvey({ id: surveyId });
      }
    } catch (error) {
      setStatusError(getErrorMessage(error, "Failed to update survey status"));
    }
  };

  if (!survey) {
    return <div className="p-8">Loading...</div>;
  }

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-border bg-background/85 px-6 py-4 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/surveys">
              <Button variant="ghost" size="sm">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div className="min-w-0">
              <Input
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setHasChanges(true);
                }}
                className="h-auto border-none bg-transparent p-0 text-lg font-semibold shadow-none focus-visible:ring-0"
                placeholder="Survey name"
              />
              <div className="mt-1 flex items-center gap-2">
                <Badge
                  variant="status"
                  dotColor={
                    survey.status === "active"
                      ? "open"
                      : survey.status === "paused"
                        ? "snoozed"
                        : "neutral"
                  }
                >
                  {survey.status}
                </Badge>
                <Badge variant="status" dotColor={format === "small" ? "ai" : "neutral"}>
                  {format} format
                </Badge>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleToggleStatus}>
              {survey.status === "active" ? (
                <>
                  <Pause className="h-4 w-4 mr-2" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Activate
                </>
              )}
            </Button>
            <Button onClick={handleSave} disabled={!hasChanges}>
              <Save className="h-4 w-4 mr-2" />
              Save
            </Button>
          </div>
        </div>

        {(saveError || statusError) && (
          <div className="mt-3 space-y-2">
            {saveError && (
              <Alert variant="destructive" data-testid="survey-save-error" className="py-2">
                <AlertDescription className="text-foreground">{saveError}</AlertDescription>
              </Alert>
            )}
            {statusError && (
              <Alert variant="destructive" data-testid="survey-status-error" className="py-2">
                <AlertDescription className="text-foreground">{statusError}</AlertDescription>
              </Alert>
            )}
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-4 mt-4">
          {[
            { id: "builder", label: "Builder", icon: Plus },
            { id: "targeting", label: "Targeting", icon: Eye },
            { id: "settings", label: "Settings", icon: Settings },
            { id: "analytics", label: "Analytics", icon: BarChart3 },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              data-testid={`survey-tab-${tab.id}`}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium transition-colors ${
                activeTab === tab.id
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
            >
              <tab.icon className="h-4 w-4" />
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-auto bg-surface-2/40 p-6">
        {activeTab === "builder" && (
          <SurveyBuilderTab
            format={format}
            setFormat={setFormat}
            introStep={introStep}
            setIntroStep={setIntroStep}
            thankYouStep={thankYouStep}
            setThankYouStep={setThankYouStep}
            questionEditor={questionEditor}
            onDirty={() => setHasChanges(true)}
          />
        )}

        {activeTab === "targeting" && (
          <SurveyTargetingTab
            workspaceId={activeWorkspace?._id}
            audienceRules={audienceRules}
            setAudienceRules={setAudienceRules}
            triggers={triggers}
            setTriggers={setTriggers}
            frequency={frequency}
            setFrequency={setFrequency}
            scheduling={scheduling}
            setScheduling={setScheduling}
            onDirty={() => setHasChanges(true)}
          />
        )}

        {activeTab === "settings" && (
          <SurveySettingsTab
            format={format}
            showProgressBar={showProgressBar}
            setShowProgressBar={setShowProgressBar}
            showDismissButton={showDismissButton}
            setShowDismissButton={setShowDismissButton}
            description={description}
            setDescription={setDescription}
            onDirty={() => setHasChanges(true)}
          />
        )}

        {activeTab === "analytics" && (
          <SurveyAnalyticsTab surveyId={surveyId} questions={survey.questions} />
        )}
      </div>
    </div>
  );
}

export default function SurveyBuilderPage() {
  return (
    <AppLayout>
      <PermissionGate permission="settings.workspace" feature="surveys">
        <SurveyBuilderContent />
      </PermissionGate>
    </AppLayout>
  );
}

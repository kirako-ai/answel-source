import { useState, useCallback } from "react";
import { Check, ChevronDown, ChevronRight, ExternalLink } from "./icons";
import { Row, classNames } from "./components/ui";
import type { Id } from "@answel/convex/dataModel";
import { safeOpenUrl } from "./utils/safeOpenUrl";
import { useT } from "./i18n";
import {
  useWidgetMutation,
  useWidgetQuery,
  widgetMutationRef,
  widgetQueryRef,
} from "./lib/convex/hooks";

interface ChecklistTask {
  id: string;
  title: string;
  description?: string;
  action?: {
    type: "tour" | "url" | "event";
    tourId?: Id<"tours">;
    url?: string;
    eventName?: string;
  };
  completionType: "manual" | "auto_event" | "auto_attribute";
}

interface Checklist {
  _id: Id<"checklists">;
  name: string;
  description?: string;
  tasks: ChecklistTask[];
}

interface ChecklistOverlayProps {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors">;
  sessionToken?: string | null;
  onStartTour?: (tourId: Id<"tours">) => void;
}

type EligibleChecklistRecord = {
  checklist: Checklist;
  progress: { completedTaskIds: string[] } | null;
};

const eligibleChecklistsQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces">; visitorId: Id<"visitors">; sessionToken?: string },
  EligibleChecklistRecord[]
>("checklists:getEligible");

const completeChecklistTaskMutationRef = widgetMutationRef<
  {
    visitorId: Id<"visitors">;
    checklistId: Id<"checklists">;
    taskId: string;
    workspaceId: Id<"workspaces">;
    sessionToken?: string;
  },
  null
>("checklists:completeTask");

const uncompleteChecklistTaskMutationRef = widgetMutationRef<
  {
    visitorId: Id<"visitors">;
    checklistId: Id<"checklists">;
    taskId: string;
    workspaceId: Id<"workspaces">;
    sessionToken?: string;
  },
  null
>("checklists:uncompleteTask");

export function ChecklistOverlay({
  workspaceId,
  visitorId,
  sessionToken,
  onStartTour,
}: ChecklistOverlayProps) {
  const t = useT();
  const [expandedChecklist, setExpandedChecklist] = useState<Id<"checklists"> | null>(null);

  const eligibleChecklists = useWidgetQuery(eligibleChecklistsQueryRef, {
    workspaceId,
    visitorId,
    sessionToken: sessionToken ?? undefined,
  }) as EligibleChecklistRecord[] | undefined;

  const completeTask = useWidgetMutation(completeChecklistTaskMutationRef);
  const uncompleteTask = useWidgetMutation(uncompleteChecklistTaskMutationRef);

  const handleTaskClick = useCallback(
    async (checklist: Checklist, task: ChecklistTask, isCompleted: boolean) => {
      // Handle action first
      if (task.action) {
        if (task.action.type === "tour" && task.action.tourId && onStartTour) {
          onStartTour(task.action.tourId);
        } else if (task.action.type === "url" && task.action.url) {
          safeOpenUrl(task.action.url);
        }
      }

      // Toggle completion for manual tasks
      if (task.completionType === "manual") {
        if (isCompleted) {
          await uncompleteTask({
            visitorId,
            checklistId: checklist._id,
            taskId: task.id,
            workspaceId,
            sessionToken: sessionToken ?? undefined,
          });
        } else {
          await completeTask({
            visitorId,
            checklistId: checklist._id,
            taskId: task.id,
            workspaceId,
            sessionToken: sessionToken ?? undefined,
          });
        }
      }
    },
    [visitorId, workspaceId, sessionToken, completeTask, uncompleteTask, onStartTour]
  );

  if (!eligibleChecklists || eligibleChecklists.length === 0) {
    return null;
  }

  return (
    <div className="answel-checklists">
      {eligibleChecklists.map(({ checklist, progress }: EligibleChecklistRecord) => {
        const completedTaskIds = progress?.completedTaskIds || [];
        const completedCount = completedTaskIds.length;
        const totalCount = checklist.tasks.length;
        const progressPercent =
          totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
        const isExpanded = expandedChecklist === checklist._id;
        const isComplete = totalCount > 0 && completedCount >= totalCount;
        const tasksId = `answel-checklist-tasks-${checklist._id}`;

        return (
          <div
            key={checklist._id}
            className={classNames("answel-card", "answel-checklist", isComplete && "complete")}
          >
            <button
              type="button"
              className="answel-checklist-header"
              aria-expanded={isExpanded}
              aria-controls={tasksId}
              onClick={() => setExpandedChecklist(isExpanded ? null : checklist._id)}
            >
              <ProgressRing percent={progressPercent} />
              <span className="answel-checklist-info">
                <span className="answel-checklist-name">{checklist.name}</span>
                <span className="answel-label answel-checklist-progress-text">
                  {t("checklist.progress", { completed: completedCount, total: totalCount })}
                </span>
              </span>
              <ChevronDown
                size={16}
                className={classNames(
                  "answel-checklist-chevron",
                  isExpanded && "answel-checklist-chevron-open"
                )}
              />
            </button>

            {isExpanded && (
              <div className="answel-checklist-tasks" id={tasksId}>
                {checklist.description && (
                  <p className="answel-checklist-description">{checklist.description}</p>
                )}
                {checklist.tasks.map((task: ChecklistTask) => {
                  const isTaskCompleted = completedTaskIds.includes(task.id);
                  const actionIcon =
                    task.action?.type === "url" && task.action.url ? (
                      <ExternalLink size={14} className="answel-task-action-icon" />
                    ) : task.action?.type === "tour" && task.action.tourId ? (
                      <ChevronRight size={16} className="answel-task-action-icon" />
                    ) : null;

                  return (
                    <Row
                      key={task.id}
                      className={classNames("answel-checklist-task", isTaskCompleted && "completed")}
                      onClick={() =>
                        void handleTaskClick(checklist as Checklist, task, isTaskCompleted)
                      }
                      leading={
                        <span
                          className={classNames(
                            "answel-task-checkbox",
                            isTaskCompleted && "checked"
                          )}
                          aria-hidden="true"
                        >
                          {isTaskCompleted && <Check size={12} strokeWidth={3} />}
                        </span>
                      }
                      title={task.title}
                      description={task.description}
                      trailing={actionIcon}
                    />
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const RING_RADIUS = 15;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/** Completion ring on the primary fill, with the percentage in mono. */
function ProgressRing({ percent }: { percent: number }) {
  return (
    <span className="answel-checklist-progress-ring" aria-hidden="true">
      <svg viewBox="0 0 36 36">
        <circle className="answel-progress-bg" cx="18" cy="18" r={RING_RADIUS} />
        <circle
          className="answel-progress-fill"
          cx="18"
          cy="18"
          r={RING_RADIUS}
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - percent / 100)}
        />
      </svg>
      <span className="answel-progress-text">{percent}%</span>
    </span>
  );
}

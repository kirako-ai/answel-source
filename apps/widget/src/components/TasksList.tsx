import type { Id } from "@answel/convex/dataModel";
import { CheckSquare } from "../icons";
import { ChecklistOverlay } from "../ChecklistOverlay";
import { useT } from "../i18n";

interface TasksListProps {
  visitorId: Id<"visitors"> | null;
  activeWorkspaceId: string | undefined;
  sessionToken?: string | null;
  isValidIdFormat: boolean;
  eligibleChecklists: unknown[] | undefined;
  onStartTour: (tourId: string) => void;
}

export function TasksList({
  visitorId,
  activeWorkspaceId,
  sessionToken,
  isValidIdFormat,
  eligibleChecklists,
  onStartTour,
}: TasksListProps) {
  const t = useT();
  // Show empty state if no checklists available
  if (
    !visitorId ||
    !activeWorkspaceId ||
    !isValidIdFormat ||
    !eligibleChecklists ||
    eligibleChecklists.length === 0
  ) {
    return (
      <div className="answel-empty-list answel-list-empty">
        <span className="answel-tile">
          <CheckSquare size={16} />
        </span>
        <h3>{t("tasks.emptyTitle")}</h3>
        <p>{t("tasks.emptyBody")}</p>
      </div>
    );
  }

  return (
    <ChecklistOverlay
      workspaceId={activeWorkspaceId as Id<"workspaces">}
      visitorId={visitorId}
      sessionToken={sessionToken}
      onStartTour={onStartTour}
    />
  );
}

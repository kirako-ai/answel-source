import { CsatPrompt } from "../../CsatPrompt";
import { useT } from "../../i18n";
import { Badge } from "../ui";
import type { ConversationViewProps, CsatEligibility } from "./types";

interface ConversationResolvedStatusProps {
  conversationId: ConversationViewProps["conversationId"];
  visitorId: ConversationViewProps["visitorId"];
  sessionToken: string | undefined;
  automationSettings: ConversationViewProps["automationSettings"];
  csatEligibility: CsatEligibility | undefined;
  csatPromptVisible: boolean;
  shouldEvaluateCsat: boolean;
  onDismissCsatPrompt: () => void;
  onCsatSubmitted: () => void;
}

/** End of a resolved conversation, at the bottom of the thread: status badge, then the rating. */
export function ConversationResolvedStatus({
  conversationId,
  visitorId,
  sessionToken,
  automationSettings,
  csatEligibility,
  csatPromptVisible,
  shouldEvaluateCsat,
  onDismissCsatPrompt,
  onCsatSubmitted,
}: ConversationResolvedStatusProps) {
  const t = useT();
  return (
    <>
      <div
        className="answel-conversation-status"
        data-testid="widget-conversation-status"
        role="status"
        aria-live="polite"
      >
        <Badge variant="ok" dot className="answel-conversation-status-title">
          {t("conversation.resolved")}
        </Badge>
        {automationSettings?.askForRatingEnabled &&
          csatEligibility?.reason === "already_submitted" && (
            <p className="answel-conversation-status-body">
              {t("conversation.ratingAlreadyRecorded")}
            </p>
          )}
      </div>
      {csatPromptVisible && shouldEvaluateCsat && (
        <CsatPrompt
          conversationId={conversationId}
          visitorId={visitorId}
          sessionToken={sessionToken}
          onClose={onDismissCsatPrompt}
          onSubmitted={onCsatSubmitted}
        />
      )}
    </>
  );
}

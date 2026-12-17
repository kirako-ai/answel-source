import { useState, useEffect, useMemo, useRef } from "react";
import type { Id } from "@answel/convex/dataModel";
import { uploadSupportAttachments, type StagedSupportAttachment } from "@answel/web-shared";
import { User } from "../icons";
import { Header, IconButton, type HeaderStatus } from "./ui";
import { formatExpectedReplyTime } from "../utils/officeHours";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import { useConversationViewConvex } from "../hooks/convex/useConversationViewConvex";
import { parseMarkdown } from "../utils/parseMarkdown";
import { getDisplayedMessageContent } from "../utils/welcomeMessage";
import { getVisitorErrorFeedback, validateVisitorAttachments } from "../utils/visitorFeedback";
import { useT, useTn, useWidgetLanguage } from "../i18n";
import { MANUAL_HANDOFF_REASON } from "./conversationView/constants";
import { canTalkToHuman, isComposerSendKey } from "./conversationView/helpers";
import { ConversationFooter } from "./conversationView/Footer";
import { ConversationMessageList } from "./conversationView/MessageList";
import { ConversationResolvedStatus } from "./conversationView/ResolvedStatus";
import { VisitorAgentPanel, type LeadDetails } from "./conversationView/VisitorAgentPanel";
import type {
  AiFeedback,
  AiResponseData,
  ArticleSuggestion,
  ConversationMessage,
  ConversationViewProps,
} from "./conversationView/types";

export function ConversationView({
  conversationId,
  visitorId,
  conversationStatus,
  activeWorkspaceId,
  sessionId,
  sessionTokenRef,
  sessionToken,
  userInfo,
  automationSettings,
  officeHoursStatus,
  expectedReplyTimeMinutes,
  commonIssueButtons,
  logo,
  onBack,
  onClose,
  onSelectArticle,
  onNewConversation,
}: ConversationViewProps) {
  const t = useT();
  const tn = useTn();
  const language = useWidgetLanguage();
  const [inputValue, setInputValue] = useState("");
  const [isAiTyping, setIsAiTyping] = useState(false);
  const [aiResponseFeedback, setAiResponseFeedback] = useState<Record<string, AiFeedback>>({});
  const [showEmailCapture, setShowEmailCapture] = useState(false);
  const [emailCapturedOrDismissed, setEmailCapturedOrDismissed] = useState(() => {
    return sessionStorage.getItem("answel_email_dismissed") === "true";
  });
  const [emailCapturedThisSession, setEmailCapturedThisSession] = useState(false);
  // const [hasVisitorSentMessage, setHasVisitorSentMessage] = useState(false);
  const [lastAgentMessageCount, setLastAgentMessageCount] = useState(0);
  const [emailInput, setEmailInput] = useState("");
  const [showArticleSuggestions, setShowArticleSuggestions] = useState(false);
  const [articleSuggestions, setArticleSuggestions] = useState<ArticleSuggestion[]>([]);
  const [, setIsLoadingSuggestions] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<
    StagedSupportAttachment<Id<"supportAttachments">>[]
  >([]);
  const [isUploadingAttachments, setIsUploadingAttachments] = useState(false);
  const [csatPromptVisible, setCsatPromptVisible] = useState(false);
  const [dismissedCsatByConversation, setDismissedCsatByConversation] = useState<
    Record<string, true>
  >({});
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const conversationKey = conversationId.toString();
  const isConversationResolved = conversationStatus === "closed";
  const shouldEvaluateCsat = isConversationResolved && !!automationSettings?.askForRatingEnabled;

  const debouncedInputValue = useDebouncedValue(inputValue, 300);

  const {
    aiResponses,
    aiSettings,
    conversationData,
    csatEligibility,
    finalizeSupportAttachmentUpload,
    generateAiResponse,
    generateSupportAttachmentUploadUrl,
    handoffToHuman,
    identifyVisitor,
    messages,
    persistedVisitorProfile,
    recordBookingClick,
    searchArticleSuggestions,
    sendMessageMutation,
    submitAiFeedback,
    submitLead,
    visitorAgentSettings,
  } = useConversationViewConvex({
    conversationId,
    visitorId,
    activeWorkspaceId,
    sessionId,
    sessionToken,
    shouldEvaluateCsat,
  });

  const isVisitorAlreadyIdentified = Boolean(
    emailCapturedThisSession ||
    userInfo?.email ||
    persistedVisitorProfile?.email ||
    persistedVisitorProfile?.externalUserId
  );
  // Visitor agent (#18): for visitors the customer's app did not identify as one of its users
  const isProspect =
    persistedVisitorProfile !== undefined && !persistedVisitorProfile?.externalUserId;
  const visitorAgent = visitorAgentSettings?.enabled && isProspect ? visitorAgentSettings : null;
  const visitorAgentCapturesLeads = Boolean(visitorAgent?.leadCaptureEnabled);
  // The workspace name is only public when the visitor agent is on
  const companyName = visitorAgentSettings?.companyName ?? null;
  // Reply time under the title when the customer shows it; when the team is offline, the footer
  // shows the customer's offline message instead, so the visitor reads it once
  const headerStatus: HeaderStatus | null =
    automationSettings?.showReplyTimeEnabled &&
    officeHoursStatus?.isOpen &&
    expectedReplyTimeMinutes
      ? { text: formatExpectedReplyTime(expectedReplyTimeMinutes, tn), tone: "online" }
      : null;
  const agentMessageCount =
    messages?.filter((m: { senderType: string }) => m.senderType !== "visitor").length ?? 0;

  // Also when the status and the rating appear at the end of a resolved conversation
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isConversationResolved, csatPromptVisible]);

  useEffect(() => {
    setPendingAttachments([]);
  }, [conversationId]);

  useEffect(() => {
    const dismissed = dismissedCsatByConversation[conversationKey];
    const eligible = shouldEvaluateCsat && !!csatEligibility?.eligible && !dismissed;
    if (!eligible) {
      setCsatPromptVisible(false);
      return;
    }

    const timer = setTimeout(() => {
      setCsatPromptVisible(true);
    }, 250);
    return () => clearTimeout(timer);
  }, [conversationKey, shouldEvaluateCsat, csatEligibility?.eligible, dismissedCsatByConversation]);

  // Fetch article suggestions when user types (debounced)
  useEffect(() => {
    if (
      !debouncedInputValue ||
      debouncedInputValue.length < 2 ||
      !activeWorkspaceId ||
      !automationSettings?.suggestArticlesEnabled
    ) {
      setArticleSuggestions([]);
      setShowArticleSuggestions(false);
      return;
    }

    const fetchSuggestions = async () => {
      setIsLoadingSuggestions(true);
      try {
        const results = await searchArticleSuggestions({
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken: sessionTokenRef.current ?? "",
          origin: window.location.origin,
          query: debouncedInputValue,
          limit: 3,
          language,
        });
        setArticleSuggestions(results);
        setShowArticleSuggestions(results.length > 0);
      } catch (error) {
        console.error("Failed to fetch article suggestions:", error);
        setArticleSuggestions([]);
        setShowArticleSuggestions(false);
      } finally {
        setIsLoadingSuggestions(false);
      }
    };

    fetchSuggestions();
  }, [
    debouncedInputValue,
    activeWorkspaceId,
    automationSettings?.suggestArticlesEnabled,
    searchArticleSuggestions,
    language,
  ]);

  // Smart email capture
  useEffect(() => {
    if (!visitorId) return;
    if (isVisitorAlreadyIdentified) {
      setShowEmailCapture(false);
      return;
    }
    // if (!hasVisitorSentMessage) return;
    if (!automationSettings?.collectEmailEnabled) return;

    const agentCount = agentMessageCount;

    if (!emailCapturedOrDismissed) {
      setShowEmailCapture(true);
      return;
    }

    if (agentCount > lastAgentMessageCount && !isVisitorAlreadyIdentified) {
      setShowEmailCapture(true);
      setEmailCapturedOrDismissed(false);
    }
    setLastAgentMessageCount(agentCount);
  }, [
    visitorId,
    isVisitorAlreadyIdentified,
    // hasVisitorSentMessage,
    agentMessageCount,
    emailCapturedOrDismissed,
    lastAgentMessageCount,
    automationSettings?.collectEmailEnabled,
  ]);

  // A quick action of the visitor agent sends its question without touching the composer
  const sendMessage = async (quickMessage?: string) => {
    const fromComposer = quickMessage === undefined;
    const content = fromComposer ? inputValue : quickMessage;
    const attachments = fromComposer ? pendingAttachments : [];
    if (
      (!content.trim() && attachments.length === 0) ||
      !conversationId ||
      !visitorId ||
      !activeWorkspaceId ||
      isConversationResolved
    ) {
      return;
    }

    if (fromComposer) {
      setInputValue("");
    }

    try {
      setComposerError(null);
      await sendMessageMutation({
        conversationId,
        senderId: visitorId,
        senderType: "visitor",
        content,
        attachmentIds: attachments.map((attachment) => attachment.attachmentId),
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
      });
      if (fromComposer) {
        setPendingAttachments([]);
      }
      // if (!hasVisitorSentMessage) {
      //   setHasVisitorSentMessage(true);
      // }

      if (aiSettings?.enabled !== false || visitorAgent) {
        setIsAiTyping(true);
        try {
          const history =
            messages?.map((m: { senderType: string; content: string }) => ({
              role: m.senderType === "visitor" ? ("user" as const) : ("assistant" as const),
              content: m.content,
            })) || [];

          await generateAiResponse({
            workspaceId: activeWorkspaceId as Id<"workspaces">,
            conversationId,
            visitorId,
            sessionToken: sessionTokenRef.current ?? undefined,
            query: content,
            conversationHistory: history,
          });
        } catch (aiError) {
          console.error("AI response generation failed:", aiError);
          try {
            await handoffToHuman({
              conversationId,
              visitorId,
              sessionToken: sessionTokenRef.current ?? undefined,
              reason: "AI generation failed",
            });
          } catch (handoffError) {
            console.error("AI handoff fallback failed:", handoffError);
          }
        } finally {
          setIsAiTyping(false);
        }
      }
    } catch (error) {
      console.error("Failed to send message:", error);
      if (fromComposer) {
        setInputValue(content);
      }
      setComposerError(
        getVisitorErrorFeedback(
          error,
          { fallbackKey: "conversation.sendFailed", nextActionKey: "error.tryAgain" },
          t,
          language
        ).message
      );
    }
  };

  const handleUploadAttachments = async (files: File[]) => {
    if (!activeWorkspaceId || !visitorId || files.length === 0) {
      return;
    }

    const validationError = validateVisitorAttachments(files, pendingAttachments.length, t);
    if (validationError) {
      setComposerError(validationError.message);
      return;
    }

    setIsUploadingAttachments(true);
    try {
      setComposerError(null);
      const uploadedAttachments = await uploadSupportAttachments({
        files,
        currentCount: pendingAttachments.length,
        workspaceId: activeWorkspaceId as Id<"workspaces">,
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
        generateUploadUrl: generateSupportAttachmentUploadUrl,
        finalizeUpload: finalizeSupportAttachmentUpload,
      });
      setPendingAttachments((current) => [...current, ...uploadedAttachments]);
    } catch (error) {
      const normalizedError = getVisitorErrorFeedback(
        error,
        {
          fallbackKey: "attachments.uploadFailed",
          nextActionKey: "attachments.uploadFailedNextAction",
        },
        t,
        language
      );
      console.error("Failed to upload widget attachment:", normalizedError.message);
      setComposerError(normalizedError.message);
    } finally {
      setIsUploadingAttachments(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (
      isComposerSendKey({
        key: e.key,
        shiftKey: e.shiftKey,
        isComposing: e.nativeEvent.isComposing,
      })
    ) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleEmailSubmit = async () => {
    if (!emailInput.trim() || !visitorId) return;
    try {
      await identifyVisitor({
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
        email: emailInput.trim(),
        origin: window.location.origin,
      });
      setShowEmailCapture(false);
      setEmailCapturedOrDismissed(true);
      setEmailCapturedThisSession(true);
      setLastAgentMessageCount(agentMessageCount);
      setEmailInput("");
      sessionStorage.setItem("answel_email_dismissed", "true");
    } catch (error) {
      console.error("Failed to save email:", error);
    }
  };

  const handleSubmitLead = async (lead: LeadDetails) => {
    // The server keeps the email on this visitor's profile: no identify, which would merge the
    // visitor into another one on an email nobody verified
    await submitLead({
      conversationId,
      visitorId,
      sessionToken: sessionTokenRef.current ?? undefined,
      origin: window.location.origin,
      ...lead,
    });
    setEmailCapturedThisSession(true);
  };

  const handleBookingOpened = () => {
    void recordBookingClick({
      conversationId,
      visitorId,
      sessionToken: sessionTokenRef.current ?? undefined,
    }).catch((error: unknown) => console.error("Failed to record the booking click:", error));
  };

  const handleEmailDismiss = () => {
    setShowEmailCapture(false);
    setEmailCapturedOrDismissed(true);
    setLastAgentMessageCount(agentMessageCount);
    sessionStorage.setItem("answel_email_dismissed", "true");
  };

  const isAiMessage = (message: ConversationMessage) => {
    if (message.senderType !== "bot") {
      return false;
    }

    if (message.senderId === "ai-agent") {
      return true;
    }

    return (
      aiResponses?.some((response: { messageId: string }) => response.messageId === message._id) ??
      false
    );
  };

  const getAiResponseData = (messageId: string): AiResponseData | undefined => {
    return aiResponses?.find(
      (response: { messageId: string }) => response.messageId === messageId
    ) as AiResponseData | undefined;
  };

  const handleAiFeedback = async (responseId: string, feedback: AiFeedback) => {
    try {
      await submitAiFeedback({
        responseId: responseId as Id<"aiResponses">,
        feedback,
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
      });
      setAiResponseFeedback((prev) => ({ ...prev, [responseId]: feedback }));
    } catch (error) {
      console.error("Failed to submit feedback:", error);
    }
  };

  const handleTalkToHuman = async () => {
    if (!conversationId) return;
    try {
      await handoffToHuman({
        conversationId,
        visitorId,
        sessionToken: sessionTokenRef.current ?? undefined,
        reason: MANUAL_HANDOFF_REASON,
      });
    } catch (error) {
      console.error("Failed to handoff to human:", error);
    }
  };

  const showWaitingForHumanSupport = useMemo(() => {
    if (!messages || messages.length === 0) {
      return false;
    }

    const aiWorkflowState = conversationData?.aiWorkflowState ?? "none";
    const handoffMessageIds = new Set(
      (aiResponses ?? [])
        .filter((response: { handedOff?: boolean; messageId: string }) => response.handedOff)
        .map((response: { messageId: string }) => response.messageId)
    );

    const hasResponseTrackedHandoff = handoffMessageIds.size > 0;
    const hasConversationHandoffState = aiWorkflowState === "handoff";
    if (!hasResponseTrackedHandoff && !hasConversationHandoffState) {
      return false;
    }

    let lastHandoffMessageIndex = -1;
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const message = messages[i];
      const isTrackedHandoff = handoffMessageIds.has(message._id);
      const isAiHandoffFallback =
        hasConversationHandoffState &&
        message.senderType === "bot" &&
        message.senderId === "ai-agent";

      if (isTrackedHandoff || isAiHandoffFallback) {
        lastHandoffMessageIndex = i;
        break;
      }
    }
    if (lastHandoffMessageIndex < 0) {
      return false;
    }

    return !messages
      .slice(lastHandoffMessageIndex + 1)
      .some((message) => message.senderType === "agent" || message.senderType === "user");
  }, [aiResponses, conversationData?.aiWorkflowState, messages]);

  const dismissCsatPrompt = () => {
    setCsatPromptVisible(false);
    setDismissedCsatByConversation((prev) => ({ ...prev, [conversationKey]: true }));
  };

  const handleCsatSubmitted = () => {
    setCsatPromptVisible(false);
    setDismissedCsatByConversation((prev) => ({ ...prev, [conversationKey]: true }));
  };

  const renderedMessages = useMemo(() => {
    if (!messages) {
      return new Map<string, string>();
    }

    // An AI answer may echo content read from a website (#250): no images, and for a prospect
    // links only to the customer's own sites
    const aiOptions = {
      allowImages: false,
      allowedLinkHosts: visitorAgent
        ? [...(visitorAgent.linkHosts ?? []), window.location.hostname]
        : null,
    };
    const aiMessageIds = new Set(
      (aiResponses ?? []).map((response: { messageId: string }) => response.messageId)
    );
    const isAi = (message: ConversationMessage) =>
      message.senderType === "bot" &&
      (message.senderId === "ai-agent" || aiMessageIds.has(message._id));
    return new Map(
      (messages as ConversationMessage[]).map((message) => [
        message._id,
        parseMarkdown(
          getDisplayedMessageContent(message, t),
          isAi(message) ? aiOptions : undefined
        ),
      ])
    );
  }, [messages, t, aiResponses, visitorAgent]);

  return (
    <div className="answel-chat">
      <Header
        title={companyName ?? t("conversation.header")}
        logo={{ url: logo, name: companyName }}
        status={headerStatus}
        onBack={onBack}
        backTestId="widget-back-button"
        onClose={onClose}
        closeTestId="widget-close-button"
        actions={
          canTalkToHuman(aiSettings?.enabled, conversationData?.aiWorkflowState) && (
            <IconButton
              className="answel-talk-to-human"
              label={t("conversation.talkToHuman")}
              icon={<User />}
              onClick={handleTalkToHuman}
              data-testid="widget-talk-to-human"
            />
          )
        }
      />

      <ConversationMessageList
        messages={messages}
        aiSettingsEnabled={Boolean(aiSettings?.enabled)}
        isAiMessage={isAiMessage}
        getAiResponseData={getAiResponseData}
        aiResponseFeedback={aiResponseFeedback}
        onAiFeedback={handleAiFeedback}
        onSelectArticle={onSelectArticle}
        showWaitingForHumanSupport={showWaitingForHumanSupport}
        isAiTyping={isAiTyping}
        renderedMessages={renderedMessages}
        messagesEndRef={messagesEndRef}
      >
        {isConversationResolved && (
          <ConversationResolvedStatus
            conversationId={conversationId}
            visitorId={visitorId}
            sessionToken={sessionTokenRef.current ?? undefined}
            automationSettings={automationSettings}
            csatEligibility={csatEligibility}
            csatPromptVisible={csatPromptVisible}
            shouldEvaluateCsat={shouldEvaluateCsat}
            onDismissCsatPrompt={dismissCsatPrompt}
            onCsatSubmitted={handleCsatSubmitted}
          />
        )}
      </ConversationMessageList>

      {visitorAgent && !isConversationResolved && (
        <VisitorAgentPanel
          settings={visitorAgent}
          messages={messages}
          isAiTyping={isAiTyping}
          knownEmail={userInfo?.email ?? persistedVisitorProfile?.email}
          onSendQuickMessage={(text) => sendMessage(text)}
          onSubmitLead={handleSubmitLead}
          onBookingOpened={handleBookingOpened}
        />
      )}

      <ConversationFooter
        isConversationResolved={isConversationResolved}
        automationSettings={automationSettings}
        showEmailCapture={showEmailCapture && !visitorAgentCapturesLeads}
        emailInput={emailInput}
        onEmailInputChange={setEmailInput}
        onEmailSubmit={handleEmailSubmit}
        onEmailDismiss={handleEmailDismiss}
        officeHoursStatus={officeHoursStatus}
        commonIssueButtons={
          visitorAgent && visitorAgent.quickActions.length > 0 ? undefined : commonIssueButtons
        }
        hasMessages={Boolean(messages?.length)}
        onSelectArticle={onSelectArticle}
        onApplyConversationStarter={setInputValue}
        showArticleSuggestions={showArticleSuggestions}
        articleSuggestions={articleSuggestions}
        onSelectSuggestionArticle={(id) => {
          onSelectArticle(id as Id<"articles">);
          setShowArticleSuggestions(false);
        }}
        inputValue={inputValue}
        composerError={composerError}
        pendingAttachments={pendingAttachments}
        isUploadingAttachments={isUploadingAttachments}
        onInputChange={(value) => {
          setComposerError(null);
          setInputValue(value);
        }}
        onInputKeyDown={handleKeyDown}
        onSendMessage={() => sendMessage()}
        onUploadAttachments={handleUploadAttachments}
        onRemovePendingAttachment={(attachmentId) => {
          setComposerError(null);
          setPendingAttachments((current) =>
            current.filter((attachment) => attachment.attachmentId !== attachmentId)
          );
        }}
        onNewConversation={onNewConversation}
      />
    </div>
  );
}

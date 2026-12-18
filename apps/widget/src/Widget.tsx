import {
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { Plus, X } from "./icons";
import { Button, Launcher } from "./components/ui";
import { Home as HomeComponent, useHomeConfig } from "./components/Home";
import { ConversationList } from "./components/ConversationList";
import { ConversationView } from "./components/ConversationView";
import { HelpCenter } from "./components/HelpCenter";
import { ArticleDetail } from "./components/ArticleDetail";
import { TourPicker } from "./components/TourPicker";
import { TasksList } from "./components/TasksList";
import { TicketsList } from "./components/TicketsList";
import { TicketDetail } from "./components/TicketDetail";
import { TicketCreate } from "./components/TicketCreate";
import type { Id } from "@answel/convex/dataModel";
import { type UserIdentification } from "./main";
import { TourOverlay } from "./TourOverlay";
import { OutboundOverlay } from "./OutboundOverlay";
import { TooltipOverlay } from "./TooltipOverlay";
import { SurveyOverlay } from "./SurveyOverlay";
import { canDisplaySurvey, isSurveyHiddenByBlockingExperience } from "./utils/surveyTourGate";
import { useWidgetSession } from "./hooks/useWidgetSession";
import { useWidgetSettings } from "./hooks/useWidgetSettings";
import { useEventTracking } from "./hooks/useEventTracking";
import { useNavigationTracking } from "./hooks/useNavigationTracking";
import { useEventBatcher } from "./hooks/useEventBatcher";
import { useWidgetShellValidation } from "./hooks/useWidgetShellValidation";
import { useBlockingExperienceArbitration } from "./hooks/useBlockingExperienceArbitration";
import {
  useWidgetTabVisibility,
  type MainTab,
  type TabConfig,
} from "./hooks/useWidgetTabVisibility";
import { useWidgetUnreadCues } from "./hooks/useWidgetUnreadCues";
import { useWidgetTourBridge } from "./hooks/useWidgetTourBridge";
import { useWidgetConversationFlow } from "./hooks/useWidgetConversationFlow";
import { useWidgetArticleNavigation } from "./hooks/useWidgetArticleNavigation";
import { useWidgetTicketFlow } from "./hooks/useWidgetTicketFlow";
import { checkElementsAvailable } from "./utils/dom";
import { selectSurveyForDelivery, type SurveyDeliveryCandidate } from "@answel/sdk-core";
import { getWidgetTabHeader, resolveWidgetActiveTab } from "./widgetShell/helpers";
import type { WidgetProps, WidgetView } from "./widgetShell/types";
import { WidgetMainShell } from "./widgetShell/WidgetMainShell";
import { useWidgetQuery, widgetQueryRef } from "./lib/convex/hooks";
import { useRealtimeDemand } from "./lib/convex/transport";
import { usePreviewSettings } from "./lib/previewSettings";
import { resolveWidgetLanguage } from "@answel/types";
import { WidgetLanguageProvider, createTranslator, getBrowserLanguages } from "./i18n";
import { useVisitorLanguageSync } from "./hooks/useVisitorLanguageSync";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useBodyScrollLock } from "./hooks/useBodyScrollLock";
import { isFocusLost, trapTabKey } from "./utils/focus";
import {
  useArticleFeedback,
  useRecordArticleSearch,
  useRecordArticleView,
} from "./hooks/convex/useArticleStatsConvex";

// A conversation with a message in the last 30 minutes keeps the real-time connection open
// while the messenger is closed, so that a reply shows up without reloading the page (#43)
const RECENT_CONVERSATION_MS = 30 * 60 * 1000;

// The open window: target of the launcher's aria-controls
const WINDOW_ID = "answel-widget-window";

// Below this width the open widget covers the screen (styles/mobile.css)
const FULLSCREEN_MEDIA_QUERY = "(max-width: 480px)";

/**
 * Where focus goes when the window opens or a screen replaces the focused one: the composer in a
 * conversation (not on touch screens, where it would pop the keyboard up), otherwise the window,
 * whose name screen readers announce.
 */
function focusWindowStart(windowElement: HTMLElement | null, view: WidgetView): void {
  if (!windowElement) return;
  const isTouchScreen = Boolean(window.matchMedia?.("(pointer: coarse)").matches);
  if (view === "conversation" && !isTouchScreen) {
    const composer = windowElement.querySelector<HTMLElement>(
      "[data-testid='widget-message-input']:not(:disabled)"
    );
    if (composer) {
      composer.focus();
      return;
    }
  }
  windowElement.focus({ preventScroll: true });
}

// Visitor location, computed by Cloudflare in the geolocation Worker (workers/geolocation).
// No IP address is sent to a third party. Set VITE_GEOLOCATION_URL to "" to turn it off.
const GEOLOCATION_URL: string =
  import.meta.env.VITE_GEOLOCATION_URL ?? (import.meta.env.PROD ? "https://geo.answel.com/" : "");

/**
 * The debug panel (switch workspace, show visitor and conversation ids) is for
 * developers only: it exists in dev builds, or in production when the host page
 * URL carries ?answel_debug. Visitors never see it otherwise.
 */
function isWidgetDebugEnabled(): boolean {
  if (import.meta.env.DEV) return true;
  try {
    return new URLSearchParams(window.location.search).has("answel_debug");
  } catch {
    return false;
  }
}

type ConversationListItem = {
  _id: Id<"conversations">;
  status: "open" | "closed" | "snoozed";
  createdAt: number;
  updatedAt: number;
  lastMessageAt?: number;
  unreadByVisitor?: number;
  lastMessage?: {
    content: string;
    senderType: string;
  } | null;
};

type ArticleListItem = {
  _id: Id<"articles">;
  title: string;
  content: string;
  slug: string;
  collectionId?: Id<"collections">;
  order?: number;
  renderedContent?: string;
};

type CollectionHierarchyItem = {
  _id: Id<"collections">;
  name: string;
  parentId?: Id<"collections">;
  description?: string;
};

type OfficeHoursStatusRecord = {
  isOpen: boolean;
  offlineMessage?: string | null;
  expectedReplyTimeMinutes?: number | null;
};

type TourListItem = {
  tour: {
    _id: Id<"tours">;
    name: string;
    description?: string;
    displayMode?: "first_time_only" | "until_dismissed";
    buttonColor?: string;
    showConfetti?: boolean;
    allowSnooze?: boolean;
    allowRestart?: boolean;
  };
  steps: Array<{
    _id: Id<"tourSteps">;
    tourId: Id<"tours">;
    type: "pointer" | "post" | "video";
    order: number;
    title?: string;
    content: string;
    elementSelector?: string;
    routePath?: string;
    position?: "auto" | "left" | "right" | "above" | "below";
    size?: "small" | "large";
    advanceOn?: "click" | "elementClick" | "fieldFill";
    customButtonText?: string;
    mediaUrl?: string;
    mediaType?: "image" | "video";
  }>;
  elementSelectors: string[];
  tourStatus: string;
  progress?: {
    currentStep: number;
    status: string;
    checkpointRoute?: string;
    checkpointSelector?: string;
  };
};

type EligibleChecklistItem = {
  checklist: {
    _id: Id<"checklists">;
    name: string;
    description?: string;
    tasks: Array<{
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
    }>;
  };
  progress: { completedTaskIds: string[] } | null;
};

type ActiveSurveyRecord = SurveyDeliveryCandidate<Id<"surveys">> & {
  _id: Id<"surveys">;
  name: string;
  format: "small" | "large";
  questions: Array<{
    id: string;
    type:
      | "nps"
      | "numeric_scale"
      | "star_rating"
      | "emoji_rating"
      | "dropdown"
      | "short_text"
      | "long_text"
      | "multiple_choice";
    title: string;
    description?: string;
    required: boolean;
    storeAsAttribute?: string;
    options?: {
      scaleStart?: number;
      scaleEnd?: number;
      startLabel?: string;
      endLabel?: string;
      starLabels?: { low?: string; high?: string };
      emojiCount?: 3 | 5;
      emojiLabels?: { low?: string; high?: string };
      choices?: string[];
      allowMultiple?: boolean;
    };
  }>;
  introStep?: { title: string; description?: string; buttonText?: string };
  thankYouStep?: { title: string; description?: string; buttonText?: string };
  showProgressBar?: boolean;
  showDismissButton?: boolean;
};

type TooltipRecord = {
  _id: Id<"tooltips">;
  name: string;
  elementSelector: string;
  content: string;
  triggerType: "hover" | "click" | "auto";
  triggers?: { type: string; delaySeconds?: number };
};

type AutomationSettingsRecord = {
  suggestArticlesEnabled?: boolean;
  collectEmailEnabled?: boolean;
  showReplyTimeEnabled?: boolean;
  askForRatingEnabled?: boolean;
};

type CommonIssueButtonRecord = {
  _id: string;
  label: string;
  action: string;
  articleId?: Id<"articles">;
  conversationStarter?: string;
};

const visitorConversationsQueryRef = widgetQueryRef<
  { visitorId: Id<"visitors">; sessionToken: string; workspaceId: Id<"workspaces"> },
  ConversationListItem[]
>("conversations:listByVisitor");

const totalUnreadForVisitorQueryRef = widgetQueryRef<
  { visitorId: Id<"visitors">; sessionToken: string; workspaceId: Id<"workspaces"> },
  number
>("conversations:getTotalUnreadForVisitor");

// Articles and collections come in the widget's language when translated (#189).
type VisitorHelpCenterArgs = {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors">;
  sessionToken: string;
  language: string;
};

const articleSearchForVisitorQueryRef = widgetQueryRef<
  VisitorHelpCenterArgs & { query: string },
  ArticleListItem[]
>("articles:searchForVisitor");

const articleListForVisitorQueryRef = widgetQueryRef<VisitorHelpCenterArgs, ArticleListItem[]>(
  "articles:listForVisitor"
);

const collectionHierarchyForVisitorQueryRef = widgetQueryRef<
  VisitorHelpCenterArgs,
  CollectionHierarchyItem[]
>("collections:listHierarchyForVisitor");

const articleGetForVisitorQueryRef = widgetQueryRef<
  VisitorHelpCenterArgs & { id: Id<"articles"> },
  ArticleListItem | null
>("articles:getForVisitor");

const automationSettingsQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces"> },
  AutomationSettingsRecord
>("automationSettings:getOrCreate");

const commonIssueButtonsQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces"> },
  CommonIssueButtonRecord[]
>("commonIssueButtons:list");

const officeHoursOpenQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces"> },
  OfficeHoursStatusRecord
>("officeHours:isCurrentlyOpen");

const availableToursQueryRef = widgetQueryRef<
  {
    visitorId: Id<"visitors">;
    workspaceId: Id<"workspaces">;
    sessionToken: string;
    currentUrl: string;
  },
  TourListItem[]
>("tourProgress:getAvailableTours");

const allToursQueryRef = widgetQueryRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    sessionToken: string;
    includeTourId?: Id<"tours">;
  },
  TourListItem[]
>("tours:listAll");

const eligibleChecklistsQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces">; visitorId: Id<"visitors">; sessionToken: string },
  EligibleChecklistItem[]
>("checklists:getEligible");

const activeSurveysQueryRef = widgetQueryRef<
  { workspaceId: Id<"workspaces">; visitorId: Id<"visitors">; sessionToken: string },
  ActiveSurveyRecord[]
>("surveys:getActiveSurveys");

const availableTooltipsQueryRef = widgetQueryRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    sessionToken: string;
    triggerContext: {
      currentUrl?: string;
      timeOnPageSeconds?: number;
      scrollPercent?: number;
      firedEventName?: string;
      isExitIntent?: boolean;
    };
  },
  TooltipRecord[]
>("tooltips:getAvailableTooltips");

export function Widget({
  workspaceId: _workspaceId,
  initialUser,
  convexUrl,
  trackPageViews,
  onboardingVerificationToken,
  verificationToken,
  clientVersion,
  clientIdentifier,
  language: forcedLanguage,
}: WidgetProps) {
  // Settings preview of the admin app (#517): starts open, no visitor session
  const previewSettings = usePreviewSettings();
  const isPreview = previewSettings !== null;

  // ── View / navigation state ────────────────────────────────────────
  const [view, setView] = useState<WidgetView>(() =>
    isPreview ? "conversation-list" : "launcher"
  );
  const [activeTab, setActiveTab] = useState<MainTab>("home");
  const [userInfo, setUserInfo] = useState<UserIdentification | undefined>(initialUser);
  const [showDebug, setShowDebug] = useState(false);
  const [debugEnabled] = useState(isWidgetDebugEnabled);
  const [debugWorkspaceId, setDebugWorkspaceId] = useState(_workspaceId || "");
  const [activeWorkspaceId, setActiveWorkspaceId] = useState(_workspaceId);
  const [forcedTourId, setForcedTourId] = useState<Id<"tours"> | null>(null);
  const [dismissedTourIds, setDismissedTourIds] = useState<Set<string>>(new Set());
  const [sessionShownSurveyIds, setSessionShownSurveyIds] = useState<Set<string>>(new Set());
  const [completedSurveyIds, setCompletedSurveyIds] = useState<Set<string>>(new Set());
  const [surveyEligibilityUnavailable, setSurveyEligibilityUnavailable] = useState(false);
  const [toursEligibilityUnavailable, setToursEligibilityUnavailable] = useState(false);
  const [outboundEligibilityUnavailable, setOutboundEligibilityUnavailable] = useState(false);
  const [tourBlockingActive, setTourBlockingActive] = useState(false);
  const [outboundBlockingState, setOutboundBlockingState] = useState<{
    hasPendingPost: boolean;
    hasActivePost: boolean;
    hasResolved: boolean;
  }>({
    hasPendingPost: false,
    hasActivePost: false,
    hasResolved: false,
  });
  const locationFetchedRef = useRef(false);

  // ── Tooltip trigger context ────────────────────────────────────────
  const [tooltipTriggerContext, setTooltipTriggerContext] = useState<{
    currentUrl?: string;
    timeOnPageSeconds?: number;
    scrollPercent?: number;
    firedEventName?: string;
    isExitIntent?: boolean;
  }>({
    currentUrl: typeof window !== "undefined" ? window.location.href : undefined,
  });

  const { isValidIdFormat, workspaceValidation, workspaceError, originError } =
    useWidgetShellValidation(activeWorkspaceId);

  // Shell ownership boundaries:
  // - `useWidgetShellValidation` handles workspace + origin gating.
  // - `useBlockingExperienceArbitration` handles blocker priority and release.
  // - `useWidgetTabVisibility` owns tab visibility/fallback semantics.
  // - `useWidgetUnreadCues` owns unread cue side effects and suppression rules.
  // - `useWidgetTourBridge` owns host callback registration/update/cleanup.

  const {
    sessionId,
    visitorId,
    setVisitorId,
    visitorIdRef,
    sessionToken,
    sessionTokenRef,
    bootError,
  } = useWidgetSession({
    activeWorkspaceId,
    userInfo,
    // Without a validated workspace the session never boots: a preview creates no visitor
    workspaceValidation: isPreview ? undefined : workspaceValidation,
    isOpen: view !== "launcher",
    onboardingVerificationToken,
    verificationToken,
    clientVersion,
    clientIdentifier,
  });

  // The page's origin is refused, by the origin check or by the session boot: the widget stays
  // hidden and says why once in the console (#469)
  // A preview runs in the admin app, whatever the allowed origins.
  const blockedOriginReason = isPreview
    ? null
    : (originError ?? (bootError?.code === "PERMISSION_DENIED" ? bootError.message : null));
  const originWarningShownRef = useRef(false);
  useEffect(() => {
    if (!blockedOriginReason || originWarningShownRef.current) return;
    originWarningShownRef.current = true;
    console.warn(
      `[answel widget] The widget is disabled on ${window.location.origin}: ${blockedOriginReason}. ` +
        "Add it in Settings > Security > Allowed Origins."
    );
  }, [blockedOriginReason]);

  const { messengerSettings, effectiveTheme } = useWidgetSettings(
    activeWorkspaceId,
    isValidIdFormat,
    previewSettings
  );

  // Language of the widget's built-in texts (decision of 2026-12-11, #22)
  const widgetLanguage = useMemo(
    () =>
      resolveWidgetLanguage({
        forcedLanguage,
        browserLanguages: getBrowserLanguages(),
        supportedLanguages: messengerSettings.supportedLanguages,
        defaultLanguage: messengerSettings.defaultLanguage,
      }),
    [forcedLanguage, messengerSettings.supportedLanguages, messengerSettings.defaultLanguage]
  );
  const t = useMemo(() => createTranslator(widgetLanguage), [widgetLanguage]);
  useVisitorLanguageSync({ visitorId, sessionToken, language: widgetLanguage });

  const eventBatcher = useEventBatcher({
    convexUrl,
    activeWorkspaceId,
    sessionId,
    sessionTokenRef,
  });

  const { handleTrackEvent } = useEventTracking({
    visitorId,
    activeWorkspaceId,
    sessionToken,
    sessionTokenRef,
    userInfo,
    setUserInfo,
    onTrackEventName: (name) => {
      setTooltipTriggerContext((prev) => ({ ...prev, firedEventName: name }));
    },
    eventBatcher,
  });

  useNavigationTracking({
    trackPageViews,
    visitorId,
    activeWorkspaceId,
    eventBatcher,
    onTrackEvent: handleTrackEvent,
    onTooltipContextChange: setTooltipTriggerContext,
  });

  // ── Mutations still used directly ──────────────────────────────────
  const {
    articleSearchQuery,
    setArticleSearchQuery,
    selectedArticleId,
    clearSelectedArticle,
    selectedHelpCollectionKey,
    setSelectedHelpCollectionKey,
    isCollapsingLargeArticle,
    isLargeArticleView,
    clearArticlePresentation,
    openArticleDetail,
    handleBackFromArticle,
    handleToggleArticleLargeScreen,
  } = useWidgetArticleNavigation({
    view,
    onViewChange: setView,
    onTabChange: setActiveTab,
  });

  // ── Queries ────────────────────────────────────────────────────────
  const visitorConversations = useWidgetQuery(
    visitorConversationsQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? { visitorId, sessionToken, workspaceId: activeWorkspaceId as Id<"workspaces"> }
      : "skip"
  ) as ConversationListItem[] | undefined;

  const lastOpenConversationActivityAt = useMemo(() => {
    let latest: number | undefined;
    for (const conversation of visitorConversations ?? []) {
      if (conversation.status !== "open") continue;
      const activityAt = conversation.lastMessageAt ?? conversation.updatedAt;
      if (latest === undefined || activityAt > latest) latest = activityAt;
    }
    return latest;
  }, [visitorConversations]);
  const [realtimeClock, setRealtimeClock] = useState(() => Date.now());
  const hasRecentConversation =
    lastOpenConversationActivityAt !== undefined &&
    realtimeClock - lastOpenConversationActivityAt < RECENT_CONVERSATION_MS;
  useEffect(() => {
    if (lastOpenConversationActivityAt === undefined) return;
    const delay = lastOpenConversationActivityAt + RECENT_CONVERSATION_MS - Date.now();
    // Re-evaluate when the conversation stops being recent
    const timer = setTimeout(() => setRealtimeClock(Date.now()), Math.max(delay, 0) + 1000);
    return () => clearTimeout(timer);
  }, [lastOpenConversationActivityAt, realtimeClock]);
  useRealtimeDemand(!isPreview && (view !== "launcher" || hasRecentConversation));

  const {
    conversationId,
    selectedConversation,
    openConversation,
    clearConversationSelection,
    resetDraftConversationState,
    openFreshConversation,
    handleNewConversation,
    handleSelectConversation,
    handleBackToList,
    syncConversationReadState,
  } = useWidgetConversationFlow({
    activeWorkspaceId,
    visitorId,
    visitorIdRef,
    sessionTokenRef,
    visitorConversations,
    onViewChange: setView,
  });

  const {
    commentAttachments,
    createTicketAttachments,
    isUploadingAttachments,
    visitorTickets,
    selectedTicket,
    ticketForm,
    isSubmittingTicket,
    ticketErrorFeedback,
    handleBackFromTickets,
    openTicketCreate,
    handleSelectTicket,
    handleSubmitTicket,
    handleAddTicketComment,
    removeCommentAttachment,
    removeCreateTicketAttachment,
    uploadCommentAttachments,
    uploadCreateTicketAttachments,
  } = useWidgetTicketFlow({
    activeWorkspaceId,
    isValidIdFormat,
    visitorId,
    sessionToken,
    sessionTokenRef,
    onViewChange: setView,
    onTabChange: setActiveTab,
    language: widgetLanguage,
  });

  const totalUnread = useWidgetQuery(
    totalUnreadForVisitorQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? { visitorId, sessionToken, workspaceId: activeWorkspaceId as Id<"workspaces"> }
      : "skip"
  ) as number | undefined;

  const normalizedUnreadCount = useMemo(() => {
    if (typeof totalUnread === "number") {
      return Number.isFinite(totalUnread) && totalUnread > 0 ? Math.floor(totalUnread) : 0;
    }
    const parsedCount = Number(totalUnread ?? 0);
    return Number.isFinite(parsedCount) && parsedCount > 0 ? Math.floor(parsedCount) : 0;
  }, [totalUnread]);

  const articleSearchResults = useWidgetQuery(
    articleSearchForVisitorQueryRef,
    isValidIdFormat && visitorId && sessionToken && articleSearchQuery.length >= 2
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          query: articleSearchQuery,
          language: widgetLanguage,
        }
      : "skip"
  ) as ArticleListItem[] | undefined;

  // List published articles for browsing (when not searching), filtered by visitor audience
  const publishedArticles = useWidgetQuery(
    articleListForVisitorQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          language: widgetLanguage,
        }
      : "skip"
  ) as ArticleListItem[] | undefined;
  const publishedCollections = useWidgetQuery(
    collectionHierarchyForVisitorQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          language: widgetLanguage,
        }
      : "skip"
  ) as CollectionHierarchyItem[] | undefined;

  const selectedArticleFromBrowseResults = useMemo(() => {
    if (!selectedArticleId) return undefined;

    const fromSearch = articleSearchResults?.find((article) => article._id === selectedArticleId);
    if (fromSearch) return fromSearch;

    return publishedArticles?.find((article) => article._id === selectedArticleId);
  }, [selectedArticleId, articleSearchResults, publishedArticles]);
  const selectedArticleQuery = useWidgetQuery(
    articleGetForVisitorQueryRef,
    isValidIdFormat &&
      selectedArticleId &&
      !selectedArticleFromBrowseResults &&
      activeWorkspaceId &&
      visitorId &&
      sessionToken
      ? {
          id: selectedArticleId,
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          language: widgetLanguage,
        }
      : "skip"
  ) as ArticleListItem | null | undefined;
  const selectedArticle = selectedArticleFromBrowseResults ?? selectedArticleQuery ?? null;
  const isSelectedArticleLoading =
    Boolean(selectedArticleId) &&
    !selectedArticleFromBrowseResults &&
    selectedArticleQuery === undefined;

  // Help center statistics (#192)
  const statsWorkspaceId = isValidIdFormat ? (activeWorkspaceId as Id<"workspaces">) : undefined;
  const openedArticleId = view === "article-detail" ? (selectedArticle?._id ?? null) : null;
  useRecordArticleView(statsWorkspaceId, visitorId, sessionToken, openedArticleId);
  useRecordArticleSearch(
    statsWorkspaceId,
    visitorId,
    sessionToken,
    articleSearchQuery,
    articleSearchResults?.length
  );
  const articleFeedback = useArticleFeedback(
    statsWorkspaceId,
    visitorId,
    sessionToken,
    openedArticleId
  );

  // Automation settings for self-serve features (getOrCreate returns defaults for new workspaces)
  const automationSettings = useWidgetQuery(
    automationSettingsQueryRef,
    isValidIdFormat ? { workspaceId: activeWorkspaceId as Id<"workspaces"> } : "skip"
  ) as AutomationSettingsRecord | undefined;

  // Common issue buttons for quick actions
  const commonIssueButtons = useWidgetQuery(
    commonIssueButtonsQueryRef,
    isValidIdFormat ? { workspaceId: activeWorkspaceId as Id<"workspaces"> } : "skip"
  ) as CommonIssueButtonRecord[] | undefined;

  // Office hours for reply time expectations
  const officeHoursStatus = useWidgetQuery(
    officeHoursOpenQueryRef,
    isValidIdFormat ? { workspaceId: activeWorkspaceId as Id<"workspaces"> } : "skip"
  ) as OfficeHoursStatusRecord | undefined;

  // Tour queries
  const availableTours = useWidgetQuery(
    availableToursQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? {
          visitorId,
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          sessionToken,
          currentUrl: window.location.href,
        }
      : "skip"
  ) as TourListItem[] | undefined;

  const allTours = useWidgetQuery(
    allToursQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? { workspaceId: activeWorkspaceId as Id<"workspaces">, visitorId, sessionToken }
      : "skip"
  ) as TourListItem[] | undefined;
  // startTour and a checklist launch need the steps of one active tour even outside its audience.
  const forcedTours = useWidgetQuery(
    allToursQueryRef,
    isValidIdFormat && visitorId && sessionToken && forcedTourId
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          includeTourId: forcedTourId,
        }
      : "skip"
  ) as TourListItem[] | undefined;

  // Checklist query for showing empty state
  const eligibleChecklists = useWidgetQuery(
    eligibleChecklistsQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? { workspaceId: activeWorkspaceId as Id<"workspaces">, visitorId, sessionToken }
      : "skip"
  ) as EligibleChecklistItem[] | undefined;

  const activeSurveys = useWidgetQuery(
    activeSurveysQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
        }
      : "skip"
  ) as ActiveSurveyRecord[] | undefined;
  type ActiveSurvey = ActiveSurveyRecord;
  const [displayedSurvey, setDisplayedSurvey] = useState<ActiveSurvey | null>(null);

  // Available tooltips based on audience rules and triggers. The time on page stays out of the
  // query (it changes every second, which refetched the query and closed an open tooltip): the
  // widget applies a "time on page" delay itself.
  const tooltipQueryContext = useMemo(
    () => ({
      currentUrl: tooltipTriggerContext.currentUrl,
      firedEventName: tooltipTriggerContext.firedEventName,
    }),
    [tooltipTriggerContext.currentUrl, tooltipTriggerContext.firedEventName]
  );
  const availableTooltips = useWidgetQuery(
    availableTooltipsQueryRef,
    isValidIdFormat && visitorId && sessionToken
      ? {
          workspaceId: activeWorkspaceId as Id<"workspaces">,
          visitorId,
          sessionToken,
          triggerContext: tooltipQueryContext,
        }
      : "skip"
  ) as TooltipRecord[] | undefined;
  const timeOnPageSeconds = tooltipTriggerContext.timeOnPageSeconds ?? 0;
  // Same list, same array: the overlay keeps an open tooltip across refetches
  const visibleTooltipsKey = JSON.stringify(
    availableTooltips?.filter(
      (tooltip) =>
        tooltip.triggers?.type !== "time_on_page" ||
        timeOnPageSeconds >= (tooltip.triggers.delaySeconds ?? 0)
    ) ?? null
  );
  const visibleTooltips = useMemo(
    () => JSON.parse(visibleTooltipsKey) as TooltipRecord[] | null,
    [visibleTooltipsKey]
  );

  const candidateSurvey = useMemo(() => {
    if (!activeSurveys || surveyEligibilityUnavailable) {
      return null;
    }
    return selectSurveyForDelivery(
      activeSurveys as Array<SurveyDeliveryCandidate<Id<"surveys">>>,
      {
        currentUrl: tooltipTriggerContext.currentUrl ?? window.location.href,
        timeOnPageSeconds: tooltipTriggerContext.timeOnPageSeconds,
        firedEventName: tooltipTriggerContext.firedEventName,
      },
      {
        sessionShownSurveyIds,
        completedSurveyIds,
      }
    ) as ActiveSurvey | null;
  }, [
    activeSurveys,
    surveyEligibilityUnavailable,
    tooltipTriggerContext.currentUrl,
    tooltipTriggerContext.timeOnPageSeconds,
    tooltipTriggerContext.firedEventName,
    sessionShownSurveyIds,
    completedSurveyIds,
  ]);

  /*
   * TODO(2026-02-25): Add dedicated scheduler E2E coverage by Friday, 2026-02-27.
   * Scope:
   * - Seed tour + outbound post + large survey at the same time and assert order:
   *   tour -> outbound post -> large survey.
   * - Assert deferred experiences are not tracked as "shown" until visible.
   * - Assert queue release behavior for each blocker exit path:
   *   tour complete, tour dismiss, outbound dismiss, survey complete, survey dismiss.
   * - Assert forced tours preempt queued blockers and queued blockers resume after tour exit.
   * - Run the same assertions in compact/mobile viewport to catch stacking and interaction regressions.
   */
  const hasForcedTourCandidate = Boolean(
    forcedTourId &&
    forcedTours?.some((tourData) => tourData.tour._id === forcedTourId && tourData.steps.length > 0)
  );
  const hasRegularTourCandidate = Boolean(
    availableTours?.some(
      (tourData) => tourData.steps.length > 0 && !dismissedTourIds.has(String(tourData.tour._id))
    )
  );
  const hasTourBlockingCandidate = Boolean(
    visitorId &&
    activeWorkspaceId &&
    isValidIdFormat &&
    (hasRegularTourCandidate || hasForcedTourCandidate)
  );
  const toursReady = Boolean(
    toursEligibilityUnavailable ||
    (availableTours !== undefined && (!forcedTourId || forcedTours !== undefined))
  );
  const hasOutboundPostBlockingCandidate = outboundBlockingState.hasPendingPost;
  const hasOutboundPostBlockingActive = outboundBlockingState.hasActivePost;
  const outboundPostsReady = Boolean(
    outboundEligibilityUnavailable || outboundBlockingState.hasResolved
  );
  const hasLargeSurveyBlockingCandidate = Boolean(
    candidateSurvey && candidateSurvey.format === "large" && !displayedSurvey
  );
  const hasLargeSurveyBlockingActive = displayedSurvey?.format === "large";
  const hasActiveSurvey = Boolean(displayedSurvey);
  const {
    activeBlockingExperience,
    setActiveBlockingExperience,
    allowTourBlocking,
    allowOutboundPostBlocking,
    allowLargeSurveyBlocking,
    hasAnyPendingBlockingCandidate,
  } = useBlockingExperienceArbitration({
    hasTourBlockingCandidate,
    toursReady,
    hasOutboundPostBlockingCandidate,
    hasOutboundPostBlockingActive,
    outboundPostsReady,
    hasLargeSurveyBlockingCandidate,
    hasLargeSurveyBlockingActive,
    hasActiveSurvey,
    tourBlockingActive,
  });

  useEffect(() => {
    setDismissedTourIds((prev) => {
      if (prev.size === 0 || !availableTours) {
        return prev;
      }
      const availableIds = new Set(availableTours.map((tourData) => String(tourData.tour._id)));
      const retained = Array.from(prev).filter((id) => availableIds.has(id));
      if (retained.length === prev.size) {
        return prev;
      }
      return new Set(retained);
    });
  }, [availableTours]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    if (!window.location.href.includes("/widget-demo")) {
      return;
    }
    console.log("[answel widget][survey-debug]", {
      activeWorkspaceId,
      visitorId,
      hasSessionToken: Boolean(sessionToken),
      activeSurveysCount: activeSurveys?.length,
      candidateSurveyId: candidateSurvey?._id ?? null,
      candidateSurveyFormat: candidateSurvey?.format ?? null,
      displayedSurveyId: displayedSurvey?._id ?? null,
      displayedSurveyFormat: displayedSurvey?.format ?? null,
      surveyEligibilityUnavailable,
      activeBlockingExperience,
      hasAnyPendingBlockingCandidate,
    });
  }, [
    activeWorkspaceId,
    visitorId,
    sessionToken,
    activeSurveys,
    candidateSurvey,
    displayedSurvey,
    surveyEligibilityUnavailable,
    activeBlockingExperience,
    hasAnyPendingBlockingCandidate,
  ]);

  useEffect(() => {
    if (!(isValidIdFormat && visitorId && sessionToken && activeWorkspaceId)) {
      setSurveyEligibilityUnavailable(false);
      return;
    }
    if (activeSurveys !== undefined) {
      setSurveyEligibilityUnavailable(false);
      return;
    }

    const timeout = setTimeout(() => {
      setSurveyEligibilityUnavailable(true);
      console.warn(
        "[answel widget] Survey eligibility unavailable, continuing without survey overlay"
      );
    }, 5000);

    return () => clearTimeout(timeout);
  }, [isValidIdFormat, visitorId, sessionToken, activeWorkspaceId, activeSurveys]);

  useEffect(() => {
    if (!(isValidIdFormat && visitorId && sessionToken && activeWorkspaceId)) {
      setToursEligibilityUnavailable(false);
      return;
    }
    if (availableTours !== undefined && (!forcedTourId || forcedTours !== undefined)) {
      setToursEligibilityUnavailable(false);
      return;
    }

    const timeout = setTimeout(() => {
      setToursEligibilityUnavailable(true);
    }, 5000);

    return () => clearTimeout(timeout);
  }, [
    isValidIdFormat,
    visitorId,
    sessionToken,
    activeWorkspaceId,
    availableTours,
    forcedTourId,
    forcedTours,
  ]);

  useEffect(() => {
    if (!(isValidIdFormat && visitorId && sessionToken && activeWorkspaceId)) {
      setOutboundEligibilityUnavailable(false);
      return;
    }
    if (outboundBlockingState.hasResolved) {
      setOutboundEligibilityUnavailable(false);
      return;
    }

    const timeout = setTimeout(() => {
      setOutboundEligibilityUnavailable(true);
    }, 5000);

    return () => clearTimeout(timeout);
  }, [
    isValidIdFormat,
    visitorId,
    sessionToken,
    activeWorkspaceId,
    outboundBlockingState.hasResolved,
  ]);

  const handleOpenConversationFromCue = useCallback(
    (id: Id<"conversations">) => {
      setActiveTab("messages");
      openConversation(id);
    },
    [openConversation]
  );

  const { resetUnreadSnapshot } = useWidgetUnreadCues({
    conversationId,
    view,
    visitorConversations,
    onOpenConversation: handleOpenConversationFromCue,
    language: widgetLanguage,
  });

  useEffect(() => {
    if (displayedSurvey || !candidateSurvey) {
      return;
    }

    if (
      !canDisplaySurvey(candidateSurvey.format, {
        activeBlockingExperience,
        allowLargeSurveyBlocking,
        hasTourBlockingCandidate,
        tourBlockingActive,
        hasOutboundPostBlockingCandidate,
        hasOutboundPostBlockingActive,
        toursReady,
        outboundPostsReady,
      })
    ) {
      return;
    }

    const surveyId = candidateSurvey._id.toString();
    setSessionShownSurveyIds((prev) => {
      if (prev.has(surveyId)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(surveyId);
      return next;
    });
    setDisplayedSurvey(candidateSurvey);
  }, [
    displayedSurvey,
    candidateSurvey,
    allowLargeSurveyBlocking,
    activeBlockingExperience,
    hasAnyPendingBlockingCandidate,
    hasTourBlockingCandidate,
    tourBlockingActive,
    hasOutboundPostBlockingCandidate,
    hasOutboundPostBlockingActive,
    toursReady,
    outboundPostsReady,
  ]);

  useEffect(() => {
    setDisplayedSurvey(null);
    setSessionShownSurveyIds(new Set());
    setCompletedSurveyIds(new Set());
    setDismissedTourIds(new Set());
    setActiveBlockingExperience(null);
    setSelectedHelpCollectionKey(null);
    clearArticlePresentation();
  }, [
    sessionId,
    visitorId,
    activeWorkspaceId,
    clearArticlePresentation,
    setActiveBlockingExperience,
    setSelectedHelpCollectionKey,
  ]);

  useEffect(() => {
    resetUnreadSnapshot();
    resetDraftConversationState();
  }, [sessionId, visitorId, activeWorkspaceId, resetDraftConversationState, resetUnreadSnapshot]);

  // Handle debug workspace ID update
  const handleDebugWorkspaceUpdate = () => {
    setActiveWorkspaceId(debugWorkspaceId);
    // Reset conversation state when workspace changes
    clearConversationSelection();
    setVisitorId(null);
  };

  // (identify, trackEvent, and navigation tracking are now in extracted hooks)

  // Tour API callbacks
  const handleStartTour = useCallback((tourId: string) => {
    setView("launcher");
    setDismissedTourIds((prev) => {
      if (!prev.has(tourId)) {
        return prev;
      }
      const next = new Set(prev);
      next.delete(tourId);
      return next;
    });
    setForcedTourId(tourId as Id<"tours">);
  }, []);

  const handleGetAvailableTours = useCallback(() => {
    if (!allTours) return [];
    return allTours.map((t) => ({
      id: t.tour._id,
      name: t.tour.name,
      description: t.tour.description,
      status: t.tourStatus as "in_progress" | "completed" | "new",
      elementsAvailable: t.elementSelectors.every((sel: string) => document.querySelector(sel)),
    }));
  }, [allTours]);

  useWidgetTourBridge({
    onStartTour: handleStartTour,
    onGetAvailableTours: handleGetAvailableTours,
  });

  const markTourFinished = useCallback((tourId?: Id<"tours">) => {
    setForcedTourId(null);
    if (!tourId) {
      return;
    }
    const key = String(tourId);
    setDismissedTourIds((prev) => {
      if (prev.has(key)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  const handleTourComplete = useCallback(
    (tourId?: Id<"tours">) => {
      markTourFinished(tourId);
    },
    [markTourFinished]
  );

  const handleTourDismiss = useCallback(
    (tourId?: Id<"tours">) => {
      markTourFinished(tourId);
    },
    [markTourFinished]
  );

  const handleTourBlockingActiveChange = useCallback((isActive: boolean) => {
    setTourBlockingActive(isActive);
  }, []);

  useEffect(() => {
    if (tourBlockingActive && view !== "launcher") {
      setView("launcher");
    }
  }, [tourBlockingActive, view]);

  const handleOutboundBlockingStateChange = useCallback(
    (state: { hasPendingPost: boolean; hasActivePost: boolean; hasResolved?: boolean }) => {
      const normalized = {
        hasPendingPost: state.hasPendingPost,
        hasActivePost: state.hasActivePost,
        hasResolved: state.hasResolved ?? true,
      };
      setOutboundBlockingState((prev) => {
        if (
          prev.hasPendingPost === normalized.hasPendingPost &&
          prev.hasActivePost === normalized.hasActivePost &&
          prev.hasResolved === normalized.hasResolved
        ) {
          return prev;
        }
        return normalized;
      });
    },
    []
  );

  useEffect(() => {
    async function fetchLocation() {
      if (
        isPreview ||
        locationFetchedRef.current ||
        !GEOLOCATION_URL ||
        !convexUrl ||
        !activeWorkspaceId
      )
        return;
      locationFetchedRef.current = true;

      try {
        const response = await fetch(GEOLOCATION_URL);
        const location = await response.json();
        if (location.city || location.country) {
          setUserInfo((prev) => ({
            ...prev,
            customAttributes: {
              ...prev?.customAttributes,
              location,
            },
          }));
        }
      } catch (error) {
        console.error("Failed to fetch location:", error);
      }
    }

    fetchLocation();
  }, [isPreview, convexUrl, activeWorkspaceId]);

  // (session lifecycle, heartbeat, token refresh are now in useWidgetSession hook)
  // (article suggestions, email capture, message sending are now in ConversationView component)

  // Home configuration for customizable home page
  const isIdentifiedVisitor = !!(userInfo?.userId || userInfo?.email);
  const homeConfig = useHomeConfig(
    isValidIdFormat ? (activeWorkspaceId as Id<"workspaces">) : undefined,
    isIdentifiedVisitor
  );

  const { fallbackTab, isTabVisible } = useWidgetTabVisibility({
    activeTab,
    setActiveTab,
    homeConfig: homeConfig as {
      enabled?: boolean;
      defaultSpace?: "home" | "messages" | "help";
      tabs?: TabConfig[];
    },
  });

  // Debug panel: dev builds, or ?answel_debug in the host page URL (see isWidgetDebugEnabled)
  const debugPanel = (
    <div className="answel-debug">
      <div className="answel-debug-header">
        <span>Debug Panel</span>
        <button
          onClick={() => setShowDebug(false)}
          className="answel-debug-close"
          aria-label="Close debug panel"
        >
          <X size={16} />
        </button>
      </div>
      <div className="answel-debug-content">
        <div className="answel-debug-row">
          <label>Workspace ID:</label>
          <input
            type="text"
            value={debugWorkspaceId}
            onChange={(e) => setDebugWorkspaceId(e.target.value)}
            className="answel-debug-input"
            placeholder="Enter workspace ID"
          />
        </div>
        <button onClick={handleDebugWorkspaceUpdate} className="answel-debug-btn">
          Update Workspace
        </button>
        <div className="answel-debug-info">
          <p>
            <strong>Active:</strong> {activeWorkspaceId || "none"}
          </p>
          <p>
            <strong>Status:</strong>{" "}
            {workspaceError
              ? `Error: ${workspaceError}`
              : workspaceValidation
                ? "Valid"
                : "Loading..."}
          </p>
          <p>
            <strong>Visitor:</strong> {visitorId || "none"}
          </p>
          <p>
            <strong>Conversation:</strong> {conversationId || "none"}
          </p>
        </div>
      </div>
    </div>
  );

  const handleOpenWidget = () => {
    // Always open to conversation list first
    setView("conversation-list");
  };

  const handleCloseWidget = () => {
    if (view === "conversation" && conversationId) {
      syncConversationReadState(conversationId);
    }
    clearArticlePresentation();
    setView("launcher");
  };

  // ── Window semantics, focus and keyboard (#516) ─────────────────────
  const isOpen = view !== "launcher";
  const isSmallScreen = useMediaQuery(FULLSCREEN_MEDIA_QUERY);
  // On a small screen the open widget covers the page: a modal dialog, and the page stops scrolling
  const isFullscreen = isOpen && isSmallScreen;
  useBodyScrollLock(isFullscreen);
  const windowRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const previousViewRef = useRef(view);
  useEffect(() => {
    const previousView = previousViewRef.current;
    previousViewRef.current = view;
    if (view === "launcher") {
      // Closed from inside the window: focus goes back to the launcher
      if (previousView !== "launcher" && isFocusLost()) {
        launcherRef.current?.focus();
      }
      return;
    }
    // The settings preview sits next to the admin app's form: it never takes the focus
    if (isPreview) return;
    // Opened, or the focused control went away with the screen it was on
    if (previousView === "launcher" || isFocusLost()) {
      focusWindowStart(windowRef.current, view);
    }
  }, [view, conversationId, isPreview]);

  const handleWindowKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      // A dialog on top of the window (outbound post, survey, tour) already closed itself
      if (event.nativeEvent.defaultPrevented) return;
      event.preventDefault();
      if (isLargeArticleView) {
        handleToggleArticleLargeScreen();
      } else {
        handleCloseWidget();
      }
      return;
    }
    if (isFullscreen && windowRef.current) {
      trapTabKey(event, windowRef.current);
    }
  };

  const handleStartConversationFromArticle = async () => {
    if (!selectedArticle) {
      return;
    }

    const createdConversationId = await openFreshConversation();
    if (createdConversationId) {
      clearSelectedArticle();
      clearArticlePresentation();
    }
  };

  const handleSelectTour = (tourId: Id<"tours">) => {
    handleStartTour(tourId);
  };

  const handleSurveyComplete = () => {
    if (displayedSurvey) {
      const surveyId = displayedSurvey._id.toString();
      setCompletedSurveyIds((prev) => {
        const next = new Set(prev);
        next.add(surveyId);
        return next;
      });
    }
    setDisplayedSurvey(null);
    setTooltipTriggerContext((prev) => ({ ...prev, firedEventName: undefined }));
  };

  const handleSurveyDismiss = () => {
    setDisplayedSurvey(null);
    setTooltipTriggerContext((prev) => ({ ...prev, firedEventName: undefined }));
  };

  const availableTourCount = useMemo(
    () =>
      allTours?.filter((tour: { elementSelectors: string[] }) =>
        checkElementsAvailable(tour.elementSelectors)
      ).length || 0,
    [allTours]
  );

  // ── Main tabbed shell ──────────────────────────────────────────────
  const renderMainShell = () => {
    const resolvedActiveTab = resolveWidgetActiveTab(activeTab, fallbackTab, isTabVisible);
    const header = getWidgetTabHeader(resolvedActiveTab);

    return (
      <WidgetMainShell
        title={t(header.titleKey)}
        showNewConversationAction={header.showNew}
        resolvedActiveTab={resolvedActiveTab}
        isTabVisible={isTabVisible}
        onNewConversation={handleNewConversation}
        onCloseWidget={handleCloseWidget}
        onTabChange={setActiveTab}
        normalizedUnreadCount={normalizedUnreadCount}
        availableTourCount={availableTourCount}
        logo={{ url: messengerSettings.logo, name: workspaceValidation?.name }}
        showTeammateAvatars={messengerSettings.showTeammateAvatars}
      >
        {resolvedActiveTab === "home" && homeConfig?.enabled && (
          <HomeComponent
            workspaceId={activeWorkspaceId as Id<"workspaces">}
            visitorId={visitorId}
            sessionToken={sessionToken}
            isIdentified={isIdentifiedVisitor}
            settings={{
              welcomeMessage: messengerSettings.welcomeMessage,
              teamIntroduction: messengerSettings.teamIntroduction,
            }}
            replyTime={automationSettings?.showReplyTimeEnabled ? officeHoursStatus : null}
            conversations={visitorConversations}
            onStartConversation={handleNewConversation}
            onSelectConversation={handleSelectConversation}
            onSelectArticle={openArticleDetail}
            onSearch={(query) => {
              setArticleSearchQuery(query);
              setActiveTab("help");
            }}
          />
        )}
        {resolvedActiveTab === "messages" && (
          <ConversationList
            conversations={visitorConversations}
            logo={messengerSettings.logo}
            onSelectConversation={handleSelectConversation}
            onNewConversation={handleNewConversation}
          />
        )}
        {resolvedActiveTab === "help" && (
          <HelpCenter
            articleSearchQuery={articleSearchQuery}
            onSearchChange={setArticleSearchQuery}
            articleSearchResults={articleSearchResults}
            publishedArticles={publishedArticles}
            collections={publishedCollections}
            selectedCollectionKey={selectedHelpCollectionKey}
            onSelectedCollectionKeyChange={setSelectedHelpCollectionKey}
            onSelectArticle={openArticleDetail}
          />
        )}
        {resolvedActiveTab === "tours" && (
          <TourPicker allTours={allTours} onSelectTour={handleSelectTour} />
        )}
        {resolvedActiveTab === "tasks" && (
          <TasksList
            visitorId={visitorId}
            activeWorkspaceId={activeWorkspaceId}
            sessionToken={sessionToken}
            isValidIdFormat={isValidIdFormat}
            eligibleChecklists={eligibleChecklists}
            onStartTour={handleStartTour}
          />
        )}
        {resolvedActiveTab === "tickets" && (
          <div className="answel-tickets-view">
            <TicketsList tickets={visitorTickets} onSelectTicket={handleSelectTicket} />
            <div className="answel-ticket-create-btn-container">
              <Button
                block
                className="answel-ticket-create-btn"
                icon={<Plus size={16} />}
                onClick={openTicketCreate}
              >
                {t("tickets.new")}
              </Button>
            </div>
          </div>
        )}
      </WidgetMainShell>
    );
  };

  if (workspaceError) {
    console.error("[answel widget] Workspace validation failed:", workspaceError);
    return (
      <div className="answel-widget">
        {debugEnabled && showDebug && debugPanel}
        <div className="answel-widget-unavailable" role="status">
          <p>{t("widget.unavailable")}</p>
          {debugEnabled && (
            <button
              type="button"
              onClick={() => setShowDebug(!showDebug)}
              className="answel-debug-toggle"
            >
              {showDebug ? "Hide debug" : "Debug"}
            </button>
          )}
        </div>
      </div>
    );
  }

  if (blockedOriginReason) {
    return null;
  }

  // ── Return ─────────────────────────────────────────────────────────
  return (
    <WidgetLanguageProvider language={widgetLanguage}>
      <div
        lang={widgetLanguage}
        className={`answel-widget ${effectiveTheme === "dark" ? "answel-theme-dark" : ""} ${isLargeArticleView ? "answel-widget-article-large" : ""} ${isOpen ? "answel-widget-open" : ""}`}
      >
        {isLargeArticleView && (
          <div className="answel-widget-article-backdrop" aria-hidden="true" />
        )}
        {debugEnabled && showDebug && debugPanel}
        {view === "launcher" && messengerSettings.showLauncher && (
          <Launcher
            ref={launcherRef}
            expanded={isOpen}
            controls={WINDOW_ID}
            onClick={handleOpenWidget}
            unreadCount={normalizedUnreadCount}
            iconUrl={messengerSettings.launcherIconUrl}
          />
        )}
        {isOpen && (
          <div
            ref={windowRef}
            id={WINDOW_ID}
            className="answel-window"
            role="dialog"
            aria-modal={isFullscreen || undefined}
            aria-label={workspaceValidation?.name || t("window.label")}
            tabIndex={-1}
            onKeyDown={handleWindowKeyDown}
          >
            {view === "conversation-list" && renderMainShell()}
            {view === "conversation" && conversationId && visitorId && activeWorkspaceId && (
              <ConversationView
                conversationId={conversationId}
                visitorId={visitorId}
                conversationStatus={selectedConversation?.status ?? "open"}
                activeWorkspaceId={activeWorkspaceId}
                sessionId={sessionId}
                sessionTokenRef={sessionTokenRef}
                sessionToken={sessionToken}
                userInfo={userInfo}
                automationSettings={automationSettings}
                officeHoursStatus={
                  officeHoursStatus
                    ? {
                        isOpen: officeHoursStatus.isOpen,
                        offlineMessage: officeHoursStatus.offlineMessage ?? undefined,
                      }
                    : undefined
                }
                expectedReplyTimeMinutes={officeHoursStatus?.expectedReplyTimeMinutes ?? undefined}
                commonIssueButtons={commonIssueButtons}
                logo={messengerSettings.logo}
                onBack={handleBackToList}
                onClose={handleCloseWidget}
                onSelectArticle={openArticleDetail}
                onNewConversation={handleNewConversation}
              />
            )}
            {view === "article-detail" && (
              <ArticleDetail
                article={selectedArticle}
                isLoading={isSelectedArticleLoading}
                isLargeScreen={isLargeArticleView}
                isCollapsingLargeScreen={isCollapsingLargeArticle}
                onToggleLargeScreen={handleToggleArticleLargeScreen}
                onBack={handleBackFromArticle}
                onClose={handleCloseWidget}
                onStartConversation={handleStartConversationFromArticle}
                vote={articleFeedback.vote}
                onVote={articleFeedback.canVote ? articleFeedback.castVote : undefined}
              />
            )}
            {view === "ticket-create" && (
              <TicketCreate
                ticketForm={ticketForm ?? undefined}
                onBack={handleBackFromTickets}
                onClose={handleCloseWidget}
                onSubmit={handleSubmitTicket}
                isSubmitting={isSubmittingTicket}
                isUploadingAttachments={isUploadingAttachments}
                pendingAttachments={createTicketAttachments}
                onUploadAttachments={uploadCreateTicketAttachments}
                onRemoveAttachment={removeCreateTicketAttachment}
                errorFeedback={ticketErrorFeedback}
              />
            )}
            {view === "ticket-detail" && (
              <TicketDetail
                ticket={selectedTicket ?? undefined}
                onBack={handleBackFromTickets}
                onClose={handleCloseWidget}
                onAddComment={handleAddTicketComment}
                onUploadAttachments={uploadCommentAttachments}
                onRemoveAttachment={removeCommentAttachment}
                pendingAttachments={commentAttachments}
                isUploadingAttachments={isUploadingAttachments}
                errorFeedback={ticketErrorFeedback}
              />
            )}
          </div>
        )}

        {/* Tour Overlay */}
        {visitorId &&
          activeWorkspaceId &&
          isValidIdFormat &&
          ((availableTours && availableTours.length > 0) || (forcedTourId && forcedTours)) && (
            <TourOverlay
              key={`tour:${activeWorkspaceId}:${visitorId}:${sessionId}`}
              workspaceId={activeWorkspaceId as Id<"workspaces">}
              visitorId={visitorId}
              sessionToken={sessionToken}
              availableTours={
                (forcedTourId && forcedTours
                  ? forcedTours.map((t) => ({
                      tour: t.tour,
                      steps: t.steps,
                      progress:
                        t.tourStatus !== "new"
                          ? { currentStep: 0, status: t.tourStatus }
                          : undefined,
                    }))
                  : availableTours) || []
              }
              forcedTourId={forcedTourId}
              allowBlockingTour={allowTourBlocking}
              onBlockingActiveChange={handleTourBlockingActiveChange}
              onTourComplete={handleTourComplete}
              onTourDismiss={handleTourDismiss}
            />
          )}

        {/* Outbound Messages Overlay */}
        {visitorId && activeWorkspaceId && isValidIdFormat && (
          <OutboundOverlay
            key={`outbound:${activeWorkspaceId}:${visitorId}:${sessionId}`}
            workspaceId={activeWorkspaceId as Id<"workspaces">}
            visitorId={visitorId}
            sessionToken={sessionToken}
            sessionId={sessionId}
            currentUrl={window.location.href}
            allowBlockingPost={allowOutboundPostBlocking}
            allowChat={!hasActiveSurvey}
            onBlockingStateChange={handleOutboundBlockingStateChange}
            onStartTour={handleStartTour}
            onOpenMessenger={() => {
              setView("conversation-list");
              setActiveTab("messages");
            }}
            onStartConversation={() => {
              handleNewConversation();
            }}
            onNavigateTab={(tabId) => {
              const requestedTab = tabId as MainTab;
              setActiveTab(isTabVisible(requestedTab) ? requestedTab : fallbackTab);
              setView("conversation-list");
            }}
            onOpenArticle={openArticleDetail}
          />
        )}

        {/* Tooltip Overlay */}
        {visibleTooltips && visibleTooltips.length > 0 && (
          <TooltipOverlay tooltips={visibleTooltips} />
        )}

        {/* Survey Overlay */}
        {visitorId &&
          activeWorkspaceId &&
          isValidIdFormat &&
          displayedSurvey &&
          (() => {
            const isSurveyHiddenByBlocker = isSurveyHiddenByBlockingExperience(
              displayedSurvey.format,
              {
                activeBlockingExperience,
                tourBlockingActive,
                hasOutboundPostBlockingActive,
              }
            );
            return (
              // A small survey shown before a tour or post started stays mounted (answers kept)
              // but hidden until the blocking experience ends (#88, #396)
              <div
                data-testid="survey-overlay-gate"
                style={isSurveyHiddenByBlocker ? { display: "none" } : undefined}
              >
                <SurveyOverlay
                  survey={displayedSurvey}
                  visitorId={visitorId}
                  sessionId={sessionId}
                  sessionToken={sessionToken ?? undefined}
                  isVisible={!isSurveyHiddenByBlocker}
                  onComplete={handleSurveyComplete}
                  onDismiss={handleSurveyDismiss}
                  logoUrl={messengerSettings.logo}
                />
              </div>
            );
          })()}
      </div>
    </WidgetLanguageProvider>
  );
}

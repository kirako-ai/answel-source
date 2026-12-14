// Main SDK export
export { AnswelSDK, type DeepLinkResult, type DeepLinkType } from "./AnswelSDK";

// Components
export {
  AnswelProvider,
  useAnswelContext,
  AnswelLauncher,
  AnswelMessenger,
  AnswelHelpCenter,
  AnswelCarousel,
  AnswelSurveyRuntime,
  AnswelTickets,
  AnswelTicketDetail,
  AnswelTicketCreate,
  AnswelOutbound,
  AnswelChecklist,
  Answel,
  type AnswelProps,
  type AnswelRef,
  type AnswelUser,
  type AnswelConfig,
} from "./components";

// Hooks
export {
  useAnswel,
  useConversations,
  useConversation,
  useCreateConversation,
  useArticles,
  useArticleSearch,
  useArticle,
  useTickets,
  useTicket,
  useAIAgent,
  useOutboundMessages,
  useChecklists,
  useOfficeHours,
  useArticleSuggestions,
  useSurveyDelivery,
  useMessengerSettings,
  useAnswelTheme,
  type AnswelTheme,
  type MessengerSettings,
} from "./hooks";

// Push notifications
export {
  registerForPushNotifications,
  unregisterPushNotifications,
  configurePushNotifications,
  setupNotificationListeners,
  getPushToken,
  usePushNotifications,
  updateBadgeCount,
  clearBadgeCount,
  refreshUnreadBadge,
} from "./push";

// Re-export types from sdk-core
export type {
  SDKConfig,
  UserIdentification,
  EventProperties,
  DeviceInfo,
  VisitorState,
  ConversationState,
  ConversationSummary,
  MessageData,
  ArticleData,
  CarouselData,
  CarouselScreen,
  CarouselButton,
  SDKEvent,
  SDKEventType,
  SDKEventListener,
} from "@answel/sdk-core";

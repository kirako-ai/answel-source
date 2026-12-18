import { useState, useEffect, useCallback, useRef, useMemo, type MouseEvent } from "react";
import { X } from "./icons";
import { Avatar, Button, IconButton } from "./components/ui";
import type { Id } from "@answel/convex/dataModel";
import type { EligibleOutboundMessage, OutboundClickAction } from "@answel/types";
import { safeOpenUrl } from "./utils/safeOpenUrl";
import { useT, type MessageKey, type Translate } from "./i18n";
import { useReserveBodySpace } from "./hooks/useReserveBodySpace";
import { useModalDialog } from "./hooks/useModalDialog";
import {
  useWidgetMutation,
  useWidgetQuery,
  widgetMutationRef,
  widgetQueryRef,
} from "./lib/convex/hooks";

type ClickAction = OutboundClickAction<Id<"articles">>;
type OutboundMessage = EligibleOutboundMessage<
  Id<"outboundMessages">,
  Id<"users">,
  Id<"tours">,
  Id<"articles">
>;

const eligibleOutboundMessagesQueryRef = widgetQueryRef<
  {
    workspaceId: Id<"workspaces">;
    visitorId: Id<"visitors">;
    sessionToken?: string;
    currentUrl: string;
    sessionId: string;
  },
  OutboundMessage[]
>("outboundMessages:getEligible");

const trackOutboundImpressionMutationRef = widgetMutationRef<
  {
    messageId: Id<"outboundMessages">;
    visitorId: Id<"visitors">;
    sessionToken?: string;
    sessionId: string;
    action: "shown" | "dismissed" | "clicked";
    buttonIndex?: number;
  },
  null
>("outboundMessages:trackImpression");

// Track one visible message per type (banner, post, chat) simultaneously
interface VisibleMessages {
  banner: OutboundMessage | null;
  post: OutboundMessage | null;
  chat: OutboundMessage | null;
}

// Button labels the admin app fills in by default (apps/web outbound editor). Left as they are,
// they show in the visitor's language instead of English (#481).
const DEFAULT_BUTTON_LABELS: Record<string, MessageKey> = {
  "learn more": "outbound.learnMore",
  dismiss: "common.dismiss",
};

export function localizeButtonText(text: string, t: Translate): string {
  const key = DEFAULT_BUTTON_LABELS[text.trim().toLowerCase()];
  return key ? t(key) : text;
}

// Stagger delay between showing different message types (in ms)
const STAGGER_DELAY_MS = 100;

interface OutboundOverlayProps {
  workspaceId: Id<"workspaces">;
  visitorId: Id<"visitors">;
  sessionToken?: string | null;
  sessionId: string;
  currentUrl: string;
  allowBlockingPost?: boolean;
  allowChat?: boolean;
  onBlockingStateChange?: (state: {
    hasPendingPost: boolean;
    hasActivePost: boolean;
    hasResolved?: boolean;
  }) => void;
  onStartTour?: (tourId: Id<"tours">) => void;
  onOpenMessenger?: () => void;
  onStartConversation?: (prefillMessage?: string) => void;
  onNavigateTab?: (tabId: string) => void;
  onOpenArticle?: (articleId: Id<"articles">) => void;
}

function handleMutationResult(result: unknown) {
  if (
    result &&
    typeof result === "object" &&
    "catch" in result &&
    typeof result.catch === "function"
  ) {
    result.catch(console.error);
  }
}

export function OutboundOverlay({
  workspaceId,
  visitorId,
  sessionToken,
  sessionId,
  currentUrl,
  allowBlockingPost = true,
  allowChat = true,
  onBlockingStateChange,
  onStartTour,
  onOpenMessenger,
  onStartConversation,
  onNavigateTab,
  onOpenArticle,
}: OutboundOverlayProps) {
  const t = useT();
  const [visibleMessages, setVisibleMessages] = useState<VisibleMessages>({
    banner: null,
    post: null,
    chat: null,
  });
  const [shownMessageIds, setShownMessageIds] = useState<Set<string>>(new Set());
  const [scrollPercent, setScrollPercent] = useState(0);
  const [timeOnPage, setTimeOnPage] = useState(0);
  // Inline banners push the host page down by reserving their height on <body>.
  const [inlineBannerEl, setInlineBannerEl] = useState<HTMLDivElement | null>(null);
  useReserveBodySpace(inlineBannerEl);
  const staggerTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const eligibleMessages = useWidgetQuery(eligibleOutboundMessagesQueryRef, {
    workspaceId,
    visitorId,
    sessionToken: sessionToken ?? undefined,
    currentUrl,
    sessionId,
  }) as OutboundMessage[] | undefined;

  const trackImpression = useWidgetMutation(trackOutboundImpressionMutationRef);

  // Track scroll depth
  useEffect(() => {
    const handleScroll = () => {
      const scrollTop = window.scrollY;
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const percent = docHeight > 0 ? Math.round((scrollTop / docHeight) * 100) : 0;
      setScrollPercent(percent);
    };

    window.addEventListener("scroll", handleScroll);
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Track time on page
  useEffect(() => {
    const interval = setInterval(() => {
      setTimeOnPage((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Reset time on page when URL changes
  useEffect(() => {
    setTimeOnPage(0);
  }, [currentUrl]);

  const isTriggerReady = useCallback(
    (message: OutboundMessage): boolean => {
      const triggers = message.triggers;
      if (!triggers || triggers.type === "immediate") return true;
      if (triggers.type === "time_on_page") return timeOnPage >= (triggers.delaySeconds || 5);
      if (triggers.type === "scroll_depth") return scrollPercent >= (triggers.scrollPercent || 50);
      if (triggers.type === "page_visit") return true;
      return false;
    },
    [timeOnPage, scrollPercent]
  );

  const nextMessages = useMemo(() => {
    if (!eligibleMessages || eligibleMessages.length === 0) {
      return {
        banner: null as OutboundMessage | null,
        post: null as OutboundMessage | null,
        chat: null as OutboundMessage | null,
      };
    }

    const banner = eligibleMessages.find(
      (m) => m.type === "banner" && !shownMessageIds.has(m._id) && isTriggerReady(m)
    );
    const post = eligibleMessages.find(
      (m) => m.type === "post" && !shownMessageIds.has(m._id) && isTriggerReady(m)
    );
    const chat = eligibleMessages.find(
      (m) => m.type === "chat" && !shownMessageIds.has(m._id) && isTriggerReady(m)
    );

    return {
      banner: (banner as OutboundMessage | undefined) ?? null,
      post: (post as OutboundMessage | undefined) ?? null,
      chat: (chat as OutboundMessage | undefined) ?? null,
    };
  }, [eligibleMessages, shownMessageIds, isTriggerReady]);

  const hasResolved = eligibleMessages !== undefined;
  const hasActivePost = Boolean(visibleMessages.post);
  const hasPendingPost = Boolean(nextMessages.post && !visibleMessages.post);

  useEffect(() => {
    onBlockingStateChange?.({ hasPendingPost, hasActivePost, hasResolved });
  }, [onBlockingStateChange, hasPendingPost, hasActivePost, hasResolved]);

  useEffect(() => {
    return () => {
      onBlockingStateChange?.({ hasPendingPost: false, hasActivePost: false, hasResolved: false });
    };
  }, [onBlockingStateChange]);

  // Show all eligible messages simultaneously, grouped by type
  useEffect(() => {
    if (!nextMessages.banner && !nextMessages.post && !nextMessages.chat) return;

    const toShow: Array<{ message: OutboundMessage; delay: number }> = [];
    let delay = 0;

    if (nextMessages.banner && !visibleMessages.banner) {
      toShow.push({ message: nextMessages.banner, delay });
      delay += STAGGER_DELAY_MS;
    }
    if (nextMessages.post && !visibleMessages.post && allowBlockingPost) {
      toShow.push({ message: nextMessages.post, delay });
      delay += STAGGER_DELAY_MS;
    }
    if (nextMessages.chat && !visibleMessages.chat && allowChat) {
      toShow.push({ message: nextMessages.chat, delay });
    }

    if (toShow.length === 0) return;

    // Show each message with staggered timing
    toShow.forEach(({ message, delay: msgDelay }) => {
      const timer = setTimeout(() => {
        setVisibleMessages((prev) => ({ ...prev, [message.type]: message }));
        setShownMessageIds((prev) => new Set(prev).add(message._id));
        handleMutationResult(
          trackImpression({
            messageId: message._id,
            visitorId,
            sessionToken: sessionToken ?? undefined,
            sessionId,
            action: "shown",
          })
        );
      }, msgDelay);
      staggerTimers.current.push(timer);
    });

    return () => {
      staggerTimers.current.forEach(clearTimeout);
      staggerTimers.current = [];
    };
  }, [
    nextMessages,
    allowBlockingPost,
    allowChat,
    visibleMessages,
    visitorId,
    sessionToken,
    sessionId,
    trackImpression,
  ]);

  const handleDismiss = useCallback(
    (message: OutboundMessage) => {
      handleMutationResult(
        trackImpression({
          messageId: message._id,
          visitorId,
          sessionToken: sessionToken ?? undefined,
          sessionId,
          action: "dismissed",
        })
      );
      setVisibleMessages((prev) => ({ ...prev, [message.type]: null }));
    },
    [visitorId, sessionToken, sessionId, trackImpression]
  );

  const executeClickAction = useCallback(
    (message: OutboundMessage, action: ClickAction) => {
      switch (action.type) {
        case "open_messenger":
          handleDismiss(message);
          onOpenMessenger?.();
          break;
        case "open_new_conversation":
          handleDismiss(message);
          onStartConversation?.(action.prefillMessage);
          break;
        case "open_widget_tab":
          handleDismiss(message);
          if (action.tabId) onNavigateTab?.(action.tabId);
          break;
        case "open_help_article":
          handleDismiss(message);
          if (action.articleId) onOpenArticle?.(action.articleId as Id<"articles">);
          break;
        case "open_url":
          if (action.url) safeOpenUrl(action.url);
          handleDismiss(message);
          break;
        case "dismiss":
          handleDismiss(message);
          break;
      }
    },
    [handleDismiss, onOpenMessenger, onStartConversation, onNavigateTab, onOpenArticle]
  );

  const handleClickAction = useCallback(
    (message: OutboundMessage) => {
      handleMutationResult(
        trackImpression({
          messageId: message._id,
          visitorId,
          sessionToken: sessionToken ?? undefined,
          sessionId,
          action: "clicked",
        })
      );

      const action: ClickAction = message.content.clickAction || { type: "open_messenger" };
      executeClickAction(message, action);
    },
    [visitorId, sessionToken, sessionId, trackImpression, executeClickAction]
  );

  const handleButtonClick = useCallback(
    (
      event: MouseEvent<HTMLButtonElement>,
      message: OutboundMessage,
      button: NonNullable<OutboundMessage["content"]["buttons"]>[number],
      index: number
    ) => {
      event.stopPropagation();

      handleMutationResult(
        trackImpression({
          messageId: message._id,
          visitorId,
          sessionToken: sessionToken ?? undefined,
          sessionId,
          action: "clicked",
          buttonIndex: index,
        })
      );

      if (button.action === "url" && button.url) {
        safeOpenUrl(button.url);
      } else if (button.action === "tour" && button.tourId && onStartTour) {
        onStartTour(button.tourId as Id<"tours">);
      } else if (button.action === "open_new_conversation") {
        onStartConversation?.(button.prefillMessage);
        handleDismiss(message);
      } else if (button.action === "open_help_article" && button.articleId) {
        onOpenArticle?.(button.articleId as Id<"articles">);
        handleDismiss(message);
      } else if (button.action === "open_widget_tab" && button.tabId) {
        onNavigateTab?.(button.tabId);
        handleDismiss(message);
      }

      if (button.action === "dismiss" || button.action === "tour") {
        handleDismiss(message);
      }
    },
    [
      visitorId,
      sessionToken,
      sessionId,
      trackImpression,
      onStartTour,
      onStartConversation,
      onOpenArticle,
      onNavigateTab,
      handleDismiss,
    ]
  );

  const { banner, post, chat } = visibleMessages;
  const hasAnyVisible = banner || post || chat;

  // The post is modal: focus goes to it, Escape dismisses it, Tab stays inside
  const postRef = useRef<HTMLDivElement>(null);
  useModalDialog(postRef, {
    active: Boolean(post),
    onEscape: post ? () => handleDismiss(post) : undefined,
    trapFocus: true,
  });

  if (!hasAnyVisible) return null;

  return (
    <>
      {/* Banner: compact strip on the primary fill, at the top of the page */}
      {banner &&
        (() => {
          const isFloating = banner.content.style === "floating";
          const isDismissible = banner.content.dismissible !== false;
          return (
            <div
              ref={isFloating ? undefined : setInlineBannerEl}
              className={`answel-outbound-banner ${isFloating ? "floating" : "inline"}`}
            >
              <div className="answel-outbound-banner-content">
                <button
                  type="button"
                  className="answel-outbound-banner-text"
                  onClick={() => handleClickAction(banner)}
                >
                  {banner.content.text}
                </button>
                {banner.content.buttons && banner.content.buttons.length > 0 && (
                  <div className="answel-outbound-banner-buttons">
                    {banner.content.buttons.map((btn, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={(event) => handleButtonClick(event, banner, btn, i)}
                        className="answel-outbound-banner-btn"
                      >
                        {localizeButtonText(btn.text, t)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {isDismissible && (
                <IconButton
                  className="answel-outbound-banner-close"
                  label={t("common.dismiss")}
                  icon={<X size={16} />}
                  onClick={(event) => {
                    event.stopPropagation();
                    handleDismiss(banner);
                  }}
                />
              )}
            </div>
          );
        })()}

      {/* Post: card over a neutral backdrop */}
      {post && (
        <div className="answel-outbound-post-overlay">
          <div
            ref={postRef}
            className="answel-outbound-post"
            role="dialog"
            aria-modal="true"
            tabIndex={-1}
            aria-label={post.content.title || undefined}
          >
            <IconButton
              className="answel-outbound-post-close"
              label={t("common.dismiss")}
              icon={<X size={16} />}
              onClick={(event) => {
                event.stopPropagation();
                handleDismiss(post);
              }}
            />
            {post.content.imageUrl && (
              <img src={post.content.imageUrl} alt="" className="answel-outbound-post-image" />
            )}
            {post.content.videoUrl && (
              <video src={post.content.videoUrl} controls className="answel-outbound-post-video" />
            )}
            <div className="answel-outbound-post-content">
              {(post.content.title || post.content.body) && (
                <button
                  type="button"
                  className="answel-outbound-post-main"
                  onClick={() => handleClickAction(post)}
                >
                  {post.content.title && (
                    <span className="answel-outbound-post-title">{post.content.title}</span>
                  )}
                  {post.content.body && (
                    <span className="answel-outbound-post-body">{post.content.body}</span>
                  )}
                </button>
              )}
              {post.content.buttons && post.content.buttons.length > 0 && (
                <div className="answel-outbound-post-buttons">
                  {post.content.buttons.map((btn, i) => (
                    <Button
                      key={i}
                      variant={i === 0 ? "primary" : "outline"}
                      onClick={(event) => handleButtonClick(event, post, btn, i)}
                      className={`answel-outbound-post-btn ${i === 0 ? "primary" : "secondary"}`}
                    >
                      {localizeButtonText(btn.text, t)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Chat: message card above the launcher, signed by its sender */}
      {chat && (
        <div className="answel-outbound-chat">
          <div className="answel-outbound-chat-bubble">
            <Avatar
              className="answel-outbound-chat-avatar"
              size="lg"
              name={chat.sender?.name}
              imageUrl={chat.sender?.avatarUrl}
            />
            <div className="answel-outbound-chat-content">
              {chat.sender?.name && (
                <span className="answel-label answel-outbound-chat-sender">{chat.sender.name}</span>
              )}
              <button
                type="button"
                className="answel-outbound-chat-text"
                onClick={() => handleClickAction(chat)}
              >
                {chat.content.text}
              </button>
              {chat.content.buttons && chat.content.buttons.length > 0 && (
                <div className="answel-outbound-chat-buttons">
                  {chat.content.buttons.map((btn, i) => (
                    <Button
                      key={i}
                      size="sm"
                      variant={i === 0 ? "primary" : "outline"}
                      onClick={(event) => handleButtonClick(event, chat, btn, i)}
                      className="answel-outbound-chat-btn"
                    >
                      {localizeButtonText(btn.text, t)}
                    </Button>
                  ))}
                </div>
              )}
            </div>
            <IconButton
              className="answel-outbound-chat-close"
              label={t("common.dismiss")}
              icon={<X size={16} />}
              onClick={() => handleDismiss(chat)}
            />
          </div>
        </div>
      )}
    </>
  );
}

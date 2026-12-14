import React, {
  useState,
  useEffect,
  useImperativeHandle,
  forwardRef,
  useCallback,
  type ReactNode,
} from "react";
import { Modal } from "react-native";
import { ConvexReactClient } from "convex/react";
import { AnswelSDK } from "../AnswelSDK";
import { AnswelLauncher } from "./AnswelLauncher";
import { AnswelOutbound } from "./AnswelOutbound";
import { AnswelSurveyRuntime } from "./AnswelSurveyRuntime";
import { AnswelContextProvider } from "./AnswelProvider";
import { MessengerContent, type MainTab, type MessengerView } from "./MessengerContent";
import type { UserIdentification } from "@answel/sdk-core";
import type { MessengerConversationId } from "./messengerCompositionTypes";
import { toMessengerConversationId } from "./messengerCompositionTypes";

// ============================================================================
// Types
// ============================================================================

/**
 * User information for identification.
 * Pass this to identify the user in the messenger.
 */
export interface AnswelUser {
  /** User's email address (required for identification) */
  email: string;
  /** Optional display name */
  name?: string;
  /** Optional user ID from your system */
  userId?: string;
  /** Optional custom attributes */
  customAttributes?: Record<string, string | number | boolean>;
}

/**
 * Configuration for the Answel component.
 */
export interface AnswelConfig {
  /** Your Answel workspace ID */
  workspaceId: string;
  /** Convex URL for real-time data */
  convexUrl: string;
  /** Enable debug logging */
  debug?: boolean;
}

/**
 * Props for the Answel component.
 */
export interface AnswelProps {
  /** SDK configuration (workspaceId, convexUrl) */
  config: AnswelConfig;
  /** User information for identification (optional - prompts for email if not provided) */
  user?: AnswelUser;
  /** HMAC hash for secure identity verification (optional) */
  userHash?: string;
  /** Enable Messages tab (default: true) */
  enableMessages?: boolean;
  /** Enable Help Center tab (default: true) */
  enableHelpCenter?: boolean;
  /** Enable Tickets tab (default: true) */
  enableTickets?: boolean;
  /** Enable Product Tours (default: true) */
  enableTours?: boolean;
  /** Enable Checklists (default: true) */
  enableChecklists?: boolean;
  /** Enable Outbound Messages (default: true) */
  enableOutbound?: boolean;
  /** Enable Runtime Surveys (default: true) */
  enableSurveys?: boolean;
  /** Enable Carousels (default: true) */
  enableCarousels?: boolean;
  /** Callback when messenger opens */
  onOpen?: () => void;
  /** Callback when messenger closes */
  onClose?: () => void;
  /** Callback when user is identified */
  onUserIdentified?: (user: AnswelUser) => void;
  /** Callback for identity verification errors */
  onIdentityVerificationError?: (error: Error) => void;
  /** Children to render (your app content) */
  children?: ReactNode;
}

/**
 * Ref methods for imperative control of the Answel component.
 */
export interface AnswelRef {
  /** Open the messenger */
  present: () => void;
  /** Close the messenger */
  dismiss: () => void;
  /** Open the Help Center tab */
  presentHelpCenter: () => void;
  /** Open the Messages tab */
  presentMessages: () => void;
  /** Open the Tickets tab */
  presentTickets: () => void;
  /** Open the Checklists tab */
  presentChecklists: () => void;
  /** Open a specific conversation */
  presentConversation: (conversationId: string) => void;
  /** Open a specific article */
  presentArticle: (articleId: string) => void;
  /** Identify the current user */
  identify: (user: AnswelUser, userHash?: string) => Promise<void>;
  /** Log out the current user */
  logout: () => Promise<void>;
}

// MainTab and MessengerView types are re-exported from MessengerContent

// ============================================================================
// Context for internal state sharing
// ============================================================================

interface AnswelInternalContextValue {
  isInitialized: boolean;
  workspaceId: string;
}

const AnswelInternalContext = React.createContext<AnswelInternalContextValue | null>(null);

// Hook for internal context - reserved for future use
// function useAnswelInternal(): AnswelInternalContextValue {
//   const context = React.useContext(AnswelInternalContext);
//   if (!context) {
//     throw new Error("useAnswelInternal must be used within Answel");
//   }
//   return context;
// }

// ============================================================================
// Main Answel Component
// ============================================================================

/**
 * All-in-one Answel messenger component.
 *
 * @example
 * ```tsx
 * import { Answel } from '@answel/react-native-sdk';
 *
 * function App() {
 *   return (
 *     <Answel
 *       config={{
 *         workspaceId: "your-workspace-id",
 *         convexUrl: "https://your-convex-url.convex.cloud",
 *       }}
 *       user={{ email: "user@example.com", name: "John" }}
 *       enableTickets={true}
 *       enableHelpCenter={true}
 *     >
 *       <YourAppContent />
 *     </Answel>
 *   );
 * }
 * ```
 */
export const Answel = forwardRef<AnswelRef, AnswelProps>(function Answel(
  {
    config,
    user,
    userHash,
    enableMessages = true,
    enableHelpCenter = true,
    enableTours = true,
    enableTickets = true,
    enableChecklists = true,
    enableOutbound = true,
    enableSurveys = true,
    onOpen,
    onClose,
    onUserIdentified,
    onIdentityVerificationError,
    children,
  },
  ref
) {
  // State
  const [isInitialized, setIsInitialized] = useState(false);
  const [convexClient, setConvexClient] = useState<ConvexReactClient | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<MainTab>("home");
  const [messengerView, setMessengerView] = useState<MessengerView>("tabs");
  const [selectedConversationId, setSelectedConversationId] = useState<MessengerConversationId>(
    null
  );
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(null);
  const [identifiedUser, setIdentifiedUser] = useState<AnswelUser | null>(user ?? null);
  const handleSelectedConversationChange = useCallback((id: MessengerConversationId) => {
    setSelectedConversationId(id);
  }, []);

  // Initialize SDK
  useEffect(() => {
    let mounted = true;

    async function init() {
      if (!config.workspaceId || !config.convexUrl) {
        console.error("[answel] Missing workspaceId or convexUrl in config");
        return;
      }

      try {
        await AnswelSDK.initialize(config);
        const client = new ConvexReactClient(config.convexUrl);

        if (mounted) {
          setConvexClient(client);
          setIsInitialized(true);
        }
      } catch (error) {
        console.error("[answel] Failed to initialize:", error);
      }
    }

    init();

    return () => {
      mounted = false;
      AnswelSDK.reset().catch(console.error);
    };
  }, [config.workspaceId, config.convexUrl]);

  // Identify user when prop changes
  useEffect(() => {
    if (!isInitialized || !user) return;

    async function identify() {
      try {
        const identification: UserIdentification = {
          email: user!.email,
          name: user!.name,
          userId: user!.userId,
          userHash: userHash,
          customAttributes: user!.customAttributes,
        };

        await AnswelSDK.identify(identification);
        setIdentifiedUser(user!);
        onUserIdentified?.(user!);
      } catch (error) {
        console.error("[answel] Failed to identify user:", error);
        if (userHash) {
          onIdentityVerificationError?.(error as Error);
        }
      }
    }

    identify();
  }, [isInitialized, user?.email, user?.name, user?.userId, userHash]);

  // Imperative handle
  useImperativeHandle(ref, () => ({
    present: () => {
      setIsOpen(true);
      setMessengerView("tabs");
      onOpen?.();
    },
    dismiss: () => {
      setIsOpen(false);
      setMessengerView("tabs");
      setSelectedConversationId(null);
      setSelectedArticleId(null);
      onClose?.();
    },
    presentHelpCenter: () => {
      setActiveTab("help");
      setMessengerView("tabs");
      setIsOpen(true);
      onOpen?.();
    },
    presentMessages: () => {
      setActiveTab("messages");
      setMessengerView("tabs");
      setIsOpen(true);
      onOpen?.();
    },
    presentTickets: () => {
      setActiveTab("tickets");
      setMessengerView("tabs");
      setIsOpen(true);
      onOpen?.();
    },
    presentChecklists: () => {
      setActiveTab("tasks");
      setMessengerView("tabs");
      setIsOpen(true);
      onOpen?.();
    },
    presentConversation: (conversationId: string) => {
      setSelectedConversationId(toMessengerConversationId(conversationId));
      setMessengerView("conversation");
      setIsOpen(true);
      onOpen?.();
    },
    presentArticle: (articleId: string) => {
      setSelectedArticleId(articleId);
      setActiveTab("help");
      setMessengerView("article");
      setIsOpen(true);
      onOpen?.();
    },
    identify: async (newUser: AnswelUser, _userHash?: string) => {
      const identification: UserIdentification = {
        email: newUser.email,
        name: newUser.name,
        userId: newUser.userId,
        userHash: _userHash,
        customAttributes: newUser.customAttributes,
      };
      await AnswelSDK.identify(identification);
      setIdentifiedUser(newUser);
      onUserIdentified?.(newUser);
    },
    logout: async () => {
      await AnswelSDK.logout();
      setIdentifiedUser(null);
    },
  }));

  // Handlers
  const handleOpen = useCallback(() => {
    setIsOpen(true);
    onOpen?.();
  }, [onOpen]);

  const handleClose = useCallback(() => {
    setIsOpen(false);
    setMessengerView("tabs");
    setSelectedConversationId(null);
    setSelectedArticleId(null);
    onClose?.();
  }, [onClose]);

  // Determine available tabs (home is handled dynamically in MessengerContent based on homeConfig)
  const availableTabs: MainTab[] = ["home"]; // Home always included, visibility controlled by homeConfig
  if (enableMessages) availableTabs.push("messages");
  if (enableHelpCenter) availableTabs.push("help");
  if (enableTours) availableTabs.push("tours");
  if (enableChecklists) availableTabs.push("tasks");
  if (enableTickets) availableTabs.push("tickets");

  // Don't render until initialized
  if (!isInitialized || !convexClient) {
    return <>{children}</>;
  }

  return (
    <AnswelInternalContext.Provider value={{ isInitialized, workspaceId: config.workspaceId }}>
      <AnswelContextProvider
        value={{ isInitialized, workspaceId: config.workspaceId }}
        client={convexClient}
      >
        {/* App content */}
        {children}

        {/* Launcher button */}
        {!isOpen && <AnswelLauncher onPress={handleOpen} testID="answel-launcher" />}

        {/* Outbound messages */}
        {!isOpen && enableOutbound && <AnswelOutbound onOpenMessenger={handleOpen} />}

        {!isOpen && enableSurveys && <AnswelSurveyRuntime />}

        {/* Messenger modal - needs its own provider since Modal creates separate React tree */}
        <Modal visible={isOpen} animationType="slide" onRequestClose={handleClose}>
          <AnswelContextProvider
            value={{ isInitialized, workspaceId: config.workspaceId }}
            client={convexClient}
          >
            <MessengerContent
              activeTab={activeTab}
              setActiveTab={setActiveTab}
              messengerView={messengerView}
              setMessengerView={setMessengerView}
              selectedConversationId={selectedConversationId}
              setSelectedConversationId={handleSelectedConversationChange}
              selectedArticleId={selectedArticleId}
              setSelectedArticleId={setSelectedArticleId}
              availableTabs={availableTabs}
              onClose={handleClose}
              enableMessages={enableMessages}
              enableHelpCenter={enableHelpCenter}
              enableTickets={enableTickets}
              enableChecklists={enableChecklists}
              workspaceId={config.workspaceId}
              visitorId={null}
              isIdentified={!!identifiedUser}
            />
          </AnswelContextProvider>
        </Modal>
      </AnswelContextProvider>
    </AnswelInternalContext.Provider>
  );
});

// MessengerContent component is now in ./MessengerContent.tsx

export default Answel;

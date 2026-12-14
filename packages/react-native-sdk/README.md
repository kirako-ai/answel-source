# @answel/react-native-sdk

React Native SDK for [answel](https://answel.com): customer messaging inside your mobile app. Chat messenger, help center, tickets, product tours, checklists, surveys, outbound messages, carousels, AI agent replies and push notifications, all driven by your answel workspace.

Step-by-step installation: [docs/installation.md](docs/installation.md).

## Installation

```bash
npx expo install @answel/react-native-sdk \
  @react-native-async-storage/async-storage expo-secure-store \
  react-native-safe-area-context react-native-svg
# optional, for push notifications
npx expo install expo-notifications expo-device
```

With npm or pnpm outside Expo, use `npm install` or `pnpm add` for the same packages.

You need two values from your workspace, shown in the mobile SDK step of the answel onboarding: the workspace ID and the backend URL (`convexUrl`).

## Quick Start

```tsx
import { Answel } from "@answel/react-native-sdk";

export default function App() {
  return (
    <Answel
      config={{
        workspaceId: "your-workspace-id",
        convexUrl: "https://your-deployment.convex.cloud",
      }}
      user={{ email: "user@example.com", name: "Jane" }}
    >
      <YourAppContent />
    </Answel>
  );
}
```

This single component provides:

- **Launcher button** - Floating chat button with unread badge
- **Full messenger UI** - Tabs for Home, Messages, Help Center, Tours, Tasks and Tickets
- **User identification** - Pass the `user` prop, or let people enter their email in the app
- **Outbound messages, surveys, carousels** - Displayed automatically when targeted
- **Theming** - Colors come from your workspace settings

Use `enableMessages`, `enableHelpCenter`, `enableTickets`, `enableTours`, `enableChecklists`, `enableOutbound`, `enableSurveys` and `enableCarousels` to turn features off.

### Identity verification

To tie a conversation to a signed-in user across devices, compute on your server the HMAC-SHA256 of the user ID with the identity verification secret (workspace Security settings) and pass it as `userHash`, next to `user.userId`. Without it, the user is only a visitor with an email address: it is never merged into an existing contact.

```tsx
<Answel config={config} user={{ email, userId }} userHash={hashFromYourServer} />
```

### Imperative API

Control the messenger programmatically with a ref:

```tsx
import { Answel, type AnswelRef } from "@answel/react-native-sdk";

function App() {
  const answelRef = useRef<AnswelRef>(null);

  return (
    <Answel ref={answelRef} config={config}>
      <Button onPress={() => answelRef.current?.present()} title="Open Chat" />
      <Button onPress={() => answelRef.current?.presentHelpCenter()} title="Help" />
    </Answel>
  );
}
```

Available methods:

- `present()` - Open the messenger
- `dismiss()` - Close the messenger
- `presentHelpCenter()` - Open Help Center tab
- `presentMessages()` - Open Messages tab
- `presentTickets()` - Open Tickets tab
- `presentChecklists()` - Open Checklists tab
- `presentConversation(id)` - Open a specific conversation
- `presentArticle(id)` - Open a specific article
- `identify(user, hash?)` - Identify the current user
- `logout()` - Log out and reset

---

## Advanced Setup (Manual Control)

For more control, use individual components:

### 1. Initialize the SDK

```tsx
import { AnswelSDK } from "@answel/react-native-sdk";

await AnswelSDK.initialize({
  workspaceId: "your-workspace-id",
  convexUrl: "https://your-deployment.convex.cloud",
  debug: true,
});
```

### 2. Identify Users

```tsx
await AnswelSDK.identify({
  userId: "user-123",
  email: "user@example.com",
  name: "Jane Doe",
  customAttributes: { plan: "pro" },
});
```

### 3. Track Events

```tsx
await AnswelSDK.trackEvent("purchase_completed", {
  amount: 99.99,
  currency: "USD",
});
```

### 4. Show Messenger (Manual)

```tsx
import { AnswelProvider, AnswelMessenger, AnswelLauncher } from "@answel/react-native-sdk";

function App() {
  const [showMessenger, setShowMessenger] = useState(false);

  return (
    <AnswelProvider config={{ workspaceId: "...", convexUrl: "..." }}>
      <YourApp />
      {showMessenger ? (
        <AnswelMessenger onClose={() => setShowMessenger(false)} />
      ) : (
        <AnswelLauncher onPress={() => setShowMessenger(true)} />
      )}
    </AnswelProvider>
  );
}
```

## Components

### AnswelProvider

Wraps your app and provides SDK context.

```tsx
<AnswelProvider config={{ workspaceId: "...", convexUrl: "..." }}>{children}</AnswelProvider>
```

### AnswelLauncher

Floating button to open the messenger.

```tsx
<AnswelLauncher
  onPress={() => setShowMessenger(true)}
  backgroundColor="#0066FF"
  iconColor="#FFFFFF"
  size={60}
/>
```

### AnswelMessenger

Full chat messenger UI.

```tsx
<AnswelMessenger
  onClose={() => setShowMessenger(false)}
  headerTitle="Messages"
  primaryColor="#0066FF"
/>
```

### AnswelHelpCenter

Help center with article search.

```tsx
<AnswelHelpCenter
  onClose={() => setShowHelpCenter(false)}
  onStartConversation={() => {
    setShowHelpCenter(false);
    setShowMessenger(true);
  }}
  headerTitle="Help Center"
  primaryColor="#0066FF"
/>
```

### AnswelHome

Customizable home page with configurable cards. This component is automatically shown when the Home tab is enabled in your workspace settings.

```tsx
import { AnswelHome } from "@answel/react-native-sdk";

<AnswelHome
  workspaceId="your-workspace-id"
  visitorId={visitorId}
  isIdentified={!!user}
  onStartConversation={() => setActiveTab("messages")}
  onSelectConversation={(id) => navigateToConversation(id)}
  onSelectArticle={(id) => navigateToArticle(id)}
  onSearch={(query) => navigateToSearch(query)}
/>;
```

The Home component displays cards configured in your admin settings:

- **Welcome Header** - Logo, greeting, and team introduction
- **Search Help** - Inline article search with results
- **Recent Conversations** - Last 3 conversations with unread badges
- **Start Conversation** - CTA button to send a message
- **Featured Articles** - Top help center articles
- **Announcements** - Important updates and news

Cards can be configured to show for all users, visitors only, or identified users only.

### AnswelCarousel

Swipeable onboarding/engagement carousel.

```tsx
<AnswelCarousel
  carouselId={carouselId}
  screens={carousel.screens}
  onDismiss={() => setCarousel(null)}
  onComplete={() => setCarousel(null)}
  primaryColor="#0066FF"
/>
```

## Hooks

### useAnswel

Main hook for SDK state and actions.

```tsx
const { isInitialized, visitorState, initialize, identify, trackEvent, logout } = useAnswel();
```

### useConversations

Access conversation list.

```tsx
const { conversations, totalUnread, isLoading } = useConversations();
```

### useConversation

Access single conversation messages.

```tsx
const { messages, isLoading, sendMessage, markAsRead } = useConversation(conversationId);
```

### useArticles

Access help center articles.

```tsx
const { articles, isLoading } = useArticles();
```

### useArticleSearch

Search help center articles.

```tsx
const { results, isLoading } = useArticleSearch(query);
```

## Push Notifications

Push in the React Native SDK supports both integration modes:

1. **Your app already has push notifications**
2. **Your app only uses answel push**

In both modes:

- Call `AnswelSDK.initialize(...)` first.
- Register with `AnswelSDK.registerForPush()` (or `usePushNotifications().register()`).
- Registration is a safe no-op when required visitor/session context is missing.

### Ownership and Routing

| Concern                                    | Owned by                                          |
| ------------------------------------------ | ------------------------------------------------- |
| Visitor token registration call            | answel SDK → your configured `convexUrl`          |
| Token storage for visitor delivery         | `visitorPushTokens` in your answel Convex backend |
| Campaign/support reply routing             | answel backend visitor push path                  |
| APNs/FCM credentials used by Expo delivery | The developer's app/project push setup            |

`convexUrl` determines **which answel backend** receives token registration and campaign routing metadata.
Push deliverability still depends on the app's own Expo/APNs/FCM project credentials.

### Register with `AnswelSDK` (recommended)

```tsx
import {
  AnswelSDK,
  configurePushNotifications,
  setupNotificationListeners,
} from "@answel/react-native-sdk";

await AnswelSDK.initialize({
  workspaceId: "your-workspace-id",
  convexUrl: "https://your-deployment.convex.cloud",
});

configurePushNotifications({
  onNotificationReceived: (notification) => {
    console.log("Notification received:", notification);
  },
  onNotificationPressed: (notification) => {
    if (notification.data?.conversationId) {
      navigation.navigate("Chat", { conversationId: notification.data.conversationId });
    }
  },
});

const cleanup = await setupNotificationListeners();
const token = await AnswelSDK.registerForPush();
```

### Register with Hook API

```tsx
import { usePushNotifications } from "@answel/react-native-sdk";

const { register, unregister, token } = usePushNotifications();

await register();
// later
await unregister();
```

### Unregister

```tsx
await AnswelSDK.unregisterFromPush();
```

Use this when a user disables push or logs out of your app-level push preferences.

## Logout

```tsx
// Clear user data and reset session
await AnswelSDK.logout();
```

## TypeScript

The SDK is fully typed. Import types as needed:

```tsx
import type {
  SDKConfig,
  UserIdentification,
  EventProperties,
  VisitorState,
} from "@answel/react-native-sdk";
```

## Bare React Native (Non-Expo)

The SDK needs the Expo modules `expo-secure-store` (and, for push, `expo-notifications` and `expo-device`). In a bare React Native project, install them with `npx install-expo-modules`, then add the packages as described in [docs/installation.md](docs/installation.md).

## Requirements

- React 18.2+ and React Native 0.73+ (tested with React Native 0.81 and Expo SDK 54)
- iOS 15+ / Android API 24+
- Peer dependencies: `@react-native-async-storage/async-storage`, `expo-secure-store`, `react-native-safe-area-context`, `react-native-svg`. Optional, for push notifications: `expo-notifications`, `expo-device`.

## License

GNU Affero General Public License v3.0 (AGPL-3.0). The source code is published at https://github.com/kirako-ai/answel-source.

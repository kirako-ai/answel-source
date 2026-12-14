# React Native SDK: installation guide

Add the answel messenger to a React Native or Expo app: chat, help center, tickets, product tours, checklists, surveys, outbound messages and push notifications.

## Requirements

- React 18.2 or later, React Native 0.73 or later (tested with React Native 0.81 and Expo SDK 54)
- iOS 15 or later, Android 7.0 (API 24) or later
- An answel workspace

## 1. Get your workspace values

You need two values:

Both are shown in the mobile SDK step of the answel onboarding (the workspace ID is also in Settings):

- `workspaceId`: the ID of your workspace.
- `convexUrl`: the backend URL of your workspace.

## 2. Install the packages

With Expo:

```bash
npx expo install @answel/react-native-sdk \
  @react-native-async-storage/async-storage expo-secure-store \
  react-native-safe-area-context react-native-svg
```

With a bare React Native project, install the same packages with npm or pnpm, and run `npx install-expo-modules` first (the SDK uses `expo-secure-store`). Then install the iOS pods:

```bash
cd ios && pod install
```

Optional, for push notifications:

```bash
npx expo install expo-notifications expo-device
```

The SDK is a single package. It does not need a config plugin or any native setup of its own.

## 3. Add the messenger

Wrap your app with the `Answel` component. It renders a launcher button and the full messenger.

```tsx
import { Answel } from "@answel/react-native-sdk";

export default function App() {
  return (
    <Answel
      config={{
        workspaceId: process.env.EXPO_PUBLIC_ANSWEL_WORKSPACE_ID!,
        convexUrl: process.env.EXPO_PUBLIC_ANSWEL_CONVEX_URL!,
      }}
    >
      <YourApp />
    </Answel>
  );
}
```

Run the app. A round launcher button appears in the bottom right corner. Tapping it opens the messenger.

## 4. Identify your users

Without a `user`, people are anonymous visitors and the messenger asks for an email when needed. For signed-in users, pass them:

```tsx
<Answel config={config} user={{ email: "jane@example.com", name: "Jane", userId: "user_123" }}>
```

To make the identity trusted (conversations follow the user across devices, and the user is linked to the matching contact), compute on your server the HMAC-SHA256 of the user ID with the identity verification secret of your workspace (Settings, Security), and pass the hex digest as `userHash`. Never put the secret in the app.

```tsx
<Answel config={config} user={user} userHash={userHashFromYourServer} />
```

An email address typed in the app is only information about the visitor. It never attaches the session to an existing contact.

## 5. Control the messenger from your code

```tsx
import { useRef } from "react";
import { Answel, type AnswelRef } from "@answel/react-native-sdk";

const answel = useRef<AnswelRef>(null);

// <Answel ref={answel} ...>
answel.current?.present(); // open the messenger
answel.current?.presentHelpCenter();
answel.current?.presentTickets();
await answel.current?.logout(); // when your user signs out
```

## 6. Push notifications (optional)

Install `expo-notifications` and `expo-device`, then, after the SDK is initialized:

```tsx
import { AnswelSDK, setupNotificationListeners } from "@answel/react-native-sdk";

const cleanup = await setupNotificationListeners();
const token = await AnswelSDK.registerForPush();
```

Delivery goes through Expo push. Your app needs its own Expo, APNs and FCM credentials. Push needs a physical device.

## Troubleshooting

- `Unable to resolve module expo-secure-store`: install it (`npx expo install expo-secure-store`). It is required.
- `Unable to resolve module react-native-svg` or `@react-native-async-storage/async-storage`: same, these are peer dependencies.
- Nothing appears: check that `workspaceId` and `convexUrl` are set and correct.
- iOS crash on launch on an iOS 27 simulator with an app built on Expo SDK 54 or earlier: the app template does not use the UIScene lifecycle that iOS 27 requires. Upgrade Expo or adopt scenes in your `AppDelegate`. The SDK is not involved.

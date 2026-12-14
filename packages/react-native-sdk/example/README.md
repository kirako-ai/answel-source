# answel React Native SDK: example app

A minimal Expo app that shows the answel messenger from `@answel/react-native-sdk`, against a backend you choose.

## Run it

```bash
pnpm install                 # from the repository root
cd packages/react-native-sdk/example
cp .env.example .env.local   # then fill in the two values
pnpm ios                     # or: pnpm android
```

`.env.local`:

```
EXPO_PUBLIC_CONVEX_URL=https://your-deployment.convex.cloud
EXPO_PUBLIC_WORKSPACE_ID=your-workspace-id
```

Both values are shown in the mobile SDK step of the answel onboarding. For a test backend, see `docs/testing.md` at the repository root (`createTestWorkspace` creates a workspace).

The example uses the SDK as an app installs it: from the built package (`lib`), not from the sources. `pnpm start`, `pnpm ios`, `pnpm android` and `pnpm typecheck` build the SDK first (`pnpm build:sdk`).

## Notes

- The SDK needs `@react-native-async-storage/async-storage` and `expo-secure-store` in the app (listed in this `package.json`). `expo-notifications` and `expo-device` are only needed for push and are not installed here.
- The `ios` and `android` folders come from `expo prebuild`. With Xcode 27, `pod install` fails on pods that target iOS 12.4 or 13.4 (raise `IPHONEOS_DEPLOYMENT_TARGET` to 15.1 in the Podfile `post_install`), and an iOS 27 simulator crashes an Expo SDK 54 app at launch until the app adopts the UIScene lifecycle (a `SceneDelegate` and `UIApplicationSceneManifest` in `Info.plist`). Both are template issues, not the SDK's.
- End-to-end flows (Maestro) are in `.maestro/`.

# answel iOS SDK

Native iOS SDK for [answel](https://answel.com): customer messaging inside your iOS app. Conversations with your team and the AI agent, tickets, help center, carousels, user identification, events and push notifications, in SwiftUI and UIKit. Written in Swift, no third-party dependency.

## Requirements

- iOS 15 or later
- Xcode 15 or later (Swift 5.9)
- An answel workspace

## Install

### Swift Package Manager

In Xcode, choose **File > Add Package Dependencies**, enter `https://github.com/kirako-ai/answel-ios` and add the `AnswelSDK` product to your app target.

Or in `Package.swift`:

```swift
dependencies: [
    .package(url: "https://github.com/kirako-ai/answel-ios", from: "1.0.0")
],
targets: [
    .target(name: "MyApp", dependencies: [
        .product(name: "AnswelSDK", package: "answel-ios")
    ])
]
```

### CocoaPods

The CocoaPods central repository (trunk) stopped accepting new pods in December 2026, so the SDK is not on trunk. Point your Podfile at the repository instead:

```ruby
pod 'AnswelSDK', :git => 'https://github.com/kirako-ai/answel-ios.git', :tag => '1.0.0'
```

Then run `pod install`.

## Get your workspace values

In the answel app, open **Onboarding**: the **Install Mobile SDK** box shows your **Workspace ID** and your backend address (**Convex URL**). Neither is a secret.

## Initialize

Initialize once, when the app starts:

```swift
import SwiftUI
import AnswelSDK

@main
struct MyApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .task {
                    try? await Answel.initialize(
                        workspaceId: "YOUR_WORKSPACE_ID",
                        convexUrl: "YOUR_BACKEND_URL"
                    )
                }
        }
    }
}
```

Options:

- `theme`: an `AnswelTheme`. Without one, the SDK uses the color set in your workspace.
- `language`: `"en"`, `"fr"`, `"es"` or `"de"`. Without one, the SDK uses the first device language your workspace enabled, then the workspace default. Replies from your team are translated into this language when automatic translation is on.
- `debug: true` prints the SDK activity in the console.

`Answel.isReady` tells you whether the SDK has started. If you restrict **Settings > Allowed Origins** in answel, the SDK still works: it declares itself as an iOS app.

## Show the messenger

```swift
Answel.present()                         // conversations, tickets and help center
Answel.presentTickets()
Answel.presentHelpCenter()
Answel.presentConversation(id: "CONVERSATION_ID")
Answel.presentTicket(id: "TICKET_ID")
Answel.presentCarousel(id: "CAROUSEL_ID")
Answel.dismiss()
```

These calls present the screens over your app, in SwiftUI and UIKit apps alike: no view to add first.

To add the floating button, put `AnswelLauncher()` on top of your content. It hides itself when **Mobile SDK Enabled** is turned off in the messenger settings.

```swift
ZStack {
    MainView()
    AnswelLauncher()
}
```

To place the screens in your own layout, use the views `AnswelRootView()`, `AnswelMessenger()`, `AnswelConversationView(conversationId:)`, `AnswelTickets()`, `AnswelTicketDetail(ticketId:)`, `AnswelHelpCenter()` and `AnswelCarousel(carouselId:)`. In UIKit: `AnswelViewController`, `AnswelHelpCenterViewController`, `AnswelCarouselViewController(carouselId:)` and `AnswelLauncherViewController`.

When the AI agent is on in your workspace, it answers the visitor's messages first, as in the web widget.

## Identify users

When a user signs in:

```swift
try await Answel.identify(user: AnswelUser(
    userId: "usr_123",
    email: "user@example.com",
    name: "Jane Doe",
    company: "Acme",
    userHash: hashFromYourServer,
    customAttributes: ["plan": "pro"]
))
```

All fields are optional. `userHash` is the HMAC-SHA256 of `userId` with the identity verification secret of your workspace (**Settings > Security**), computed on your server, never in the app. With it, the user finds their conversations on every device; without it, an identified user starts with the conversations of this device only. When identity verification is **Required**, a `userId` without a valid `userHash` is refused.

In `customAttributes`, a key set to `NSNull()` removes the attribute from the contact.

## Track events

```swift
try await Answel.trackEvent("purchase_completed", properties: ["amount": 99.99, "currency": "EUR"])
```

## Push notifications

The SDK asks for the permission, registers the device with APNs, gives the APNs token to answel and opens the right screen when a notification is tapped.

1. Add the **Push Notifications** capability to your app target.
2. Forward the token and the taps from your app delegate:

```swift
final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication,
                     didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication,
                     didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in try? await Answel.setDeviceToken(deviceToken) }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse) async {
        let userInfo = response.notification.request.content.userInfo
        await MainActor.run { _ = Answel.handlePushNotification(userInfo: userInfo) }
    }
}
```

3. After `initialize`, ask for the permission: `try await Answel.registerForPush()`.

`handlePushNotification` returns `false` for notifications that are not from answel.

> Delivery: answel sends notifications directly to APNs with your Apple Developer key. Create a key with APNs enabled in **Certificates, Identifiers & Profiles > Keys**, then save the `.p8` file, Key ID, Team ID and Bundle ID in answel under **Settings > Mobile Push** (workspace admins). The SDK tells answel whether the build uses the `sandbox` or `production` APNs environment.

## Log out

```swift
await Answel.logout()
```

The session is revoked and a new anonymous visitor starts. Call it when the user signs out of your app.

## Example app

`Example/AnswelExample.xcodeproj` runs the SDK from this folder. Enter your backend address and workspace ID in the app, or pass them as launch arguments (**Product > Scheme > Edit Scheme > Arguments**):

```
-AnswelConvexUrl https://<deployment>.convex.cloud -AnswelWorkspaceId <workspace id>
```

## License

AGPL-3.0-only. See [LICENSE](LICENSE).

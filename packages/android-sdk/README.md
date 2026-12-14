# answel Android SDK

Native Android SDK for answel customer messaging: the messenger (chat with your team and the AI agent), the help center, tickets and carousels, plus user identification and event tracking. Written in Kotlin, with Jetpack Compose components and a ready-made Activity, Fragment and launcher View.

## Requirements

- Android 7.0 (API 24) or later, compile SDK 35.
- Kotlin coroutines: `initialize`, `identify`, `trackEvent`, `logout` and the ticket calls are `suspend` functions.
- For push notifications: Firebase Cloud Messaging in your app (see [Push notifications](#push-notifications)).

The SDK brings Jetpack Compose (BOM 2024.08), OkHttp, AndroidX Security and Coil, and adds the `INTERNET` permission. It ships consumer R8 rules: nothing to add to your ProGuard file.

## Installation

The SDK is published on Maven Central as `com.answel:answel-android`. Make sure `mavenCentral()` is in your repositories (it is by default in new projects):

```kotlin
// settings.gradle.kts
dependencyResolutionManagement {
    repositories {
        google()
        mavenCentral()
    }
}
```

```kotlin
// app/build.gradle.kts
dependencies {
    implementation("com.answel:answel-android:0.1.0")
}
```

Groovy:

```groovy
implementation 'com.answel:answel-android:0.1.0'
```

## Initialize

The SDK needs your workspace ID and your backend URL. In the answel app, open **Onboarding** in the sidebar: the **Install Mobile SDK** box shows your **Workspace ID** and **Convex URL**.

Initialize once, in your `Application` class:

```kotlin
import android.app.Application
import com.answel.sdk.Answel
import com.answel.sdk.AnswelConfig
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

class MyApp : Application() {
    override fun onCreate() {
        super.onCreate()
        CoroutineScope(SupervisorJob() + Dispatchers.Main).launch {
            try {
                Answel.initialize(
                    context = this@MyApp,
                    config = AnswelConfig(
                        workspaceId = "YOUR_WORKSPACE_ID",
                        convexUrl = "YOUR_BACKEND_URL"
                    )
                )
            } catch (e: Exception) {
                // Network down, unknown workspace, workspace read-only...
            }
        }
    }
}
```

`AnswelConfig` also takes:

- `language`: `"en"`, `"fr"`, `"es"` or `"de"`. Defaults to the device language when it is one of these, otherwise English. The SDK screens use it, help center articles come in that language when they are translated, and your team's replies are translated into it when automatic translation is on.
- `theme`: an `AnswelTheme` (see [Theme](#theme)).
- `debug = true`: logs SDK activity to Logcat (tag `AnswelSDK`).

The backend URL must use `https://`. `http://` is accepted only for local development (`localhost`, or `10.0.2.2` from the emulator).

The SDK keeps a random session ID on the device (encrypted shared preferences), so the same visitor and their conversations come back when the app restarts. `Answel.isReady` tells whether the SDK has started, `Answel.visitorId` returns the current visitor.

The SDK declares itself as an Android app (`clientPlatform: "android"`). A list in **Settings > Allowed Origins** restricts the web widget to your sites; it does not block the mobile SDKs, which have no web origin.

## Show the messenger

From code, with an Activity context:

```kotlin
Answel.present(activity)                                   // messenger
Answel.presentConversation(activity, conversationId)       // one conversation
Answel.presentHelpCenter(activity)                         // help center
Answel.presentCarousel(activity, carouselId = "CAROUSEL_ID")
```

Each call starts `AnswelActivity`, which ships with the SDK.

### Jetpack Compose

`AnswelLauncher` is a floating action button that opens the messenger. Pass `onClick` to replace that behavior.

```kotlin
@Composable
fun MainScreen() {
    Box(Modifier.fillMaxSize()) {
        MainContent()
        AnswelLauncher(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(16.dp)
        )
    }
}
```

To place the screens yourself: `AnswelMessenger(onClose = { ... })` (optionally `initialConversationId`), `AnswelHelpCenter(onClose = { ... }, onStartConversation = { ... })` and `AnswelCarousel(carouselId, onDismiss = { ... }, onComplete = { ... })`.

When the AI agent is enabled for your workspace, the messenger asks it for a reply after each visitor message, as the web widget does. If the AI fails, the conversation goes to your team. An open conversation checks for new messages every 3 seconds. If you show `AnswelMessenger` in your own activity, declare it with `android:windowSoftInputMode="adjustResize"` so the keyboard does not shift the screen.

### Views

```kotlin
val intent = Intent(context, AnswelActivity::class.java).apply {
    putExtra(AnswelActivity.EXTRA_SCREEN, AnswelActivity.SCREEN_HELP_CENTER)
}
startActivity(intent)
```

Screens are `SCREEN_MESSENGER` (optionally with `EXTRA_CONVERSATION_ID`), `SCREEN_HELP_CENTER` and `SCREEN_CAROUSEL` (with `EXTRA_CAROUSEL_ID`). For a Fragment: `AnswelFragment.newInstance(AnswelFragment.SCREEN_MESSENGER)`. A launcher button in an XML layout:

```xml
<com.answel.sdk.ui.views.AnswelLauncherView
    android:layout_width="wrap_content"
    android:layout_height="wrap_content"
    android:layout_gravity="bottom|end"
    android:layout_margin="16dp" />
```

## Identify users

When a user signs in:

```kotlin
Answel.identify(
    AnswelUser(
        userId = "usr_123",
        email = "user@example.com",
        name = "Jane Doe",
        company = "Acme",
        customAttributes = mapOf("plan" to "pro"),
        userHash = hmacFromYourServer
    )
)
```

`AnswelUser` needs a `userId` or an `email`. `company` is stored as a custom attribute. A custom attribute set to `null` is removed from the contact; attributes you leave out keep their value.

### Identity verification

`userHash` is the HMAC-SHA256 of `userId`, computed **on your server** with the secret from **Settings > Security > Identity Verification**. Never put the secret in the app.

- With a valid `userHash`, the device is attached to the existing contact with that `userId`: the user finds their conversations on every device.
- Without it, the user is not verified: answel never attaches the device to an existing contact, even with the same email. An email typed in the app is information about this visitor, not a way into another contact's conversations.
- If verification is **Required** for your workspace, identifying without a valid `userHash` fails.

## Track events

```kotlin
Answel.trackEvent("purchase_completed", mapOf(
    "amount" to 99.99,
    "currency" to "USD"
))
```

Property values are strings, numbers, booleans, `null`, or lists of strings or numbers; other values are left out.

## Tickets

```kotlin
val ticketId = Answel.createTicket(subject = "Export fails", description = "Since this morning", priority = "high")
val tickets = Answel.listTickets()
val comments = Answel.getTicketComments(ticketId)
Answel.addTicketComment(ticketId, "Here is a screenshot link")
```

Priorities are `low`, `normal`, `high` and `urgent`; statuses are `submitted`, `in_progress`, `waiting_on_customer` and `resolved`. The SDK has no ticket screen yet: build yours with these calls.

## Push notifications

Add Firebase Cloud Messaging to your app (the SDK only compiles against it):

```kotlin
dependencies {
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
}
```

Then declare the SDK's messaging service:

```xml
<service
    android:name="com.answel.sdk.push.AnswelMessagingService"
    android:exported="false">
    <intent-filter>
        <action android:name="com.google.firebase.MESSAGING_EVENT" />
    </intent-filter>
</service>
```

Or forward from your own `FirebaseMessagingService` (`AnswelMessagingService` is `open`, you can also extend it):

```kotlin
override fun onNewToken(token: String) {
    super.onNewToken(token)
    CoroutineScope(Dispatchers.IO).launch { Answel.registerPushToken(token) }
}

override fun onMessageReceived(remoteMessage: RemoteMessage) {
    super.onMessageReceived(remoteMessage)
    if (!Answel.handlePushNotification(remoteMessage.data)) {
        // not an answel notification
    }
}
```

The token is kept on the device and registered for the current visitor, again after `logout`. When the app opens from a notification, call `Answel.openPendingNotification(activity)` to show its conversation.

answel sends notifications directly through the FCM HTTP v1 API with a service account from your Firebase project: in the Firebase Console, open **Project settings > Service accounts**, generate a private key, then upload the JSON file in answel under **Settings > Mobile Push** (workspace admins).

## Log out

```kotlin
Answel.logout()
```

The session is revoked, the push token is detached from the user, and a new anonymous visitor starts. Call it when the user signs out of your app.

## Theme

```kotlin
val theme = AnswelTheme.fromHex(
    primaryColor = "#4F46E5",
    userMessageColor = "#4F46E5"
)

AnswelConfig(
    workspaceId = "YOUR_WORKSPACE_ID",
    convexUrl = "YOUR_BACKEND_URL",
    theme = theme
)
```

`AnswelTheme` also takes Compose `Color` values directly, and sets bubble radius, button radius and launcher size.

## Java

```java
AnswelConfig config = new AnswelConfig("YOUR_WORKSPACE_ID", "YOUR_BACKEND_URL");
AnswelTheme theme = AnswelTheme.fromHex("#4F46E5");
Answel.INSTANCE.present(activity);
```

`initialize`, `identify` and the other `suspend` functions need a Kotlin coroutine: call them from a small Kotlin helper.

## Errors

- `AnswelError.NotInitialized`: a call before `initialize` finished.
- `AnswelError.ServerError`: the backend refused the call; `code` is the answel error code, such as `NOT_AUTHENTICATED` (identity verification), `PERMISSION_DENIED` or `WORKSPACE_READ_ONLY` (subscription ended).
- `AnswelError.NetworkError`, `AnswelError.ApiError`, `AnswelError.ParseError`: network or HTTP failures.

## Example app

`example/` shows the launcher, the messenger, the help center, identification, events and logout. It reads the backend and workspace from `local.properties` at the root of this folder (never committed):

```properties
sdk.dir=/path/to/Android/sdk
answel.convexUrl=https://your-deployment.convex.cloud
answel.workspaceId=your-workspace-id
```

```bash
./gradlew :example:installDebug                                     # SDK from source
./gradlew :sdk:publishToMavenLocal                                   # then, as an app installs it:
./gradlew :example:installDebug -Panswel.sdkFromMavenLocal=true
```

## Development

```bash
./gradlew :sdk:testDebugUnitTest :sdk:lintRelease :example:assembleRelease
```

Against a test backend (never production), the visitor flow runs end to end:

```bash
ANSWEL_TEST_CONVEX_URL=https://your-test-deployment.convex.cloud ANSWEL_TEST_WORKSPACE_ID=... \
  ./gradlew :sdk:testDebugUnitTest --tests '*LiveBackendTest*'
```

JDK 17 and the Android SDK (platform 35) are required. Publishing: see `docs/sdk-android-publication.md` in the answel repository.

## License

GNU Affero General Public License v3.0 only (AGPL-3.0-only). Source: https://github.com/kirako-ai/answel-source

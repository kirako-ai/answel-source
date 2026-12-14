import SwiftUI
import UserNotifications
import AnswelSDK

/// Example app of the answel iOS SDK.
///
/// The backend address and the workspace ID come from the settings screen of the app, or from
/// launch arguments (Xcode: Product > Scheme > Edit Scheme > Arguments):
///
///     -AnswelConvexUrl https://<deployment>.convex.cloud -AnswelWorkspaceId <workspace id>
///
/// Neither is a secret, but they are not committed: each developer points the app at their own
/// workspace.
@main
struct AnswelExampleApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var appDelegate
    @StateObject private var state = ExampleState()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(state)
                .task { await state.start() }
        }
    }
}

@MainActor
final class ExampleState: ObservableObject {
    @AppStorage("AnswelConvexUrl") var convexUrl = ""
    @AppStorage("AnswelWorkspaceId") var workspaceId = ""
    @Published var status = "Not started"
    @Published var isReady = false

    func start() async {
        guard !convexUrl.isEmpty, !workspaceId.isEmpty else {
            status = "Set the backend address and the workspace ID"
            return
        }
        guard !Answel.isReady else { return }
        status = "Starting..."
        do {
            try await Answel.initialize(
                workspaceId: workspaceId,
                convexUrl: convexUrl,
                language: UserDefaults.standard.string(forKey: "AnswelLanguage"),
                debug: true
            )
            isReady = true
            status = "Ready, visitor \(Answel.visitorId ?? "-")"
            openFromLaunchArguments()
        } catch {
            status = "Failed: \(error.localizedDescription)"
        }
    }

    /// `-AnswelOpen messages|tickets|help`, `-AnswelOpenConversation <id>` or
    /// `-AnswelOpenTicket <id>` open a screen at launch (used for screenshots).
    private func openFromLaunchArguments() {
        let defaults = UserDefaults.standard
        if let id = defaults.string(forKey: "AnswelOpenConversation") {
            return Answel.presentConversation(id: id)
        }
        if let id = defaults.string(forKey: "AnswelOpenTicket") {
            return Answel.presentTicket(id: id)
        }
        switch defaults.string(forKey: "AnswelOpen") {
        case "messages": Answel.present()
        case "tickets": Answel.presentTickets()
        case "help": Answel.presentHelpCenter()
        default: break
        }
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in
            do {
                try await Answel.setDeviceToken(deviceToken)
            } catch {
                print("Failed to register the push token: \(error)")
            }
        }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("Failed to register for remote notifications: \(error)")
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .badge]
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let userInfo = response.notification.request.content.userInfo
        await MainActor.run {
            _ = Answel.handlePushNotification(userInfo: userInfo)
        }
    }
}

import Foundation
import SwiftUI
import UIKit

/// Main entry point of the answel iOS SDK.
/// Initialize the SDK, identify users, track events and present the messenger.
@MainActor
public final class Answel {

    /// Version of the SDK, sent to the backend at each session start. The release tag matches it.
    nonisolated public static let sdkVersion = "1.0.0"

    // MARK: - Singleton

    static let shared = Answel()

    // MARK: - State

    private var isInitialized = false
    private(set) var config: AnswelConfig?
    private(set) var apiClient: AnswelAPIClient?
    private(set) var sessions: SessionManager?
    private let push = PushNotificationManager()
    private var heartbeatTimer: Timer?
    private(set) var messengerSettings: MessengerSettings?
    private(set) var language: AnswelLanguage = .en
    private(set) var cachedVisitorId: String?

    private static let heartbeatInterval: TimeInterval = 30

    private init() {}

    // MARK: - Initialization

    /// Initialize the SDK. Call it once when your app starts.
    ///
    /// - Parameters:
    ///   - workspaceId: Your answel workspace ID (Settings > Installation)
    ///   - convexUrl: The answel backend address
    ///   - theme: Optional theme. Without one, the SDK uses the workspace color set in answel.
    ///   - language: Optional language ("en", "fr", "es" or "de"). Without one, the device
    ///     language when the workspace enabled it, else the workspace default.
    ///   - debug: Print debug logs
    public static func initialize(
        workspaceId: String,
        convexUrl: String,
        theme: AnswelTheme? = nil,
        language: String? = nil,
        debug: Bool = false
    ) async throws {
        try await shared.initializeInternal(
            AnswelConfig(workspaceId: workspaceId, convexUrl: convexUrl, theme: theme, language: language, debug: debug),
            session: .shared
        )
    }

    func initializeInternal(_ config: AnswelConfig, session urlSession: URLSession) async throws {
        guard !isInitialized else {
            log("SDK already initialized", level: .warning)
            return
        }
        guard !config.workspaceId.trimmingCharacters(in: .whitespaces).isEmpty else {
            throw AnswelError.invalidConfiguration("workspaceId is required.")
        }

        let apiClient = AnswelAPIClient(
            workspaceId: config.workspaceId,
            baseURL: try config.validatedBackendURL(),
            session: urlSession,
            debug: config.debug
        )
        let sessions = SessionManager(apiClient: apiClient, device: DeviceInfo.current(), debug: config.debug)

        try await sessions.start()

        self.config = config
        self.apiClient = apiClient
        self.sessions = sessions
        self.cachedVisitorId = await sessions.visitorId
        isInitialized = true

        await loadMessengerSettings()
        await syncLanguage()
        startHeartbeat()
        log("SDK initialized")
    }

    private func loadMessengerSettings() async {
        guard let apiClient = apiClient, let config = config else { return }
        let settings = try? await apiClient.getMessengerSettings()
        messengerSettings = settings
        language = AnswelLanguage.resolve(
            forced: config.language,
            deviceLanguages: Locale.preferredLanguages,
            supportedLanguages: settings?.supportedLanguages,
            defaultLanguage: settings?.defaultLanguage
        )
    }

    /// Records the visitor's language: the server translates the team's replies into it (#69).
    private func syncLanguage() async {
        guard let apiClient = apiClient, let sessions = sessions else { return }
        let language = self.language.rawValue
        do {
            try await sessions.run { session in
                try await apiClient.setLanguage(visitorId: session.visitorId, sessionToken: session.sessionToken, language: language)
            }
        } catch {
            log("Could not save the visitor language: \(error)", level: .warning)
        }
    }

    // MARK: - User identification

    /// Identify the current user. Call it when the user logs in or when you learn about them.
    /// Pass `userHash` (computed on your server) to link the session to an existing contact.
    public static func identify(user: AnswelUser) async throws {
        try await shared.identifyInternal(user: user)
    }

    private func identifyInternal(user: AnswelUser) async throws {
        let sessions = try requireSessions()
        try await sessions.identify(user: user)
        cachedVisitorId = await sessions.visitorId
        log("User identified: \(user.userId ?? user.email ?? "anonymous")")
    }

    // MARK: - Events

    /// Track a custom event for targeting and analytics.
    public static func trackEvent(_ name: String, properties: [String: Any]? = nil) async throws {
        let sessions = try shared.requireSessions()
        guard let apiClient = shared.apiClient else { throw AnswelError.notInitialized }
        nonisolated(unsafe) let properties = properties
        try await sessions.run { session in
            try await apiClient.trackEvent(
                visitorId: session.visitorId,
                sessionToken: session.sessionToken,
                sessionId: session.sessionId,
                name: name,
                properties: properties
            )
        }
    }

    // MARK: - Logout

    /// Log out the current user: the session is revoked and a new anonymous visitor starts.
    public static func logout() async {
        await shared.logoutInternal()
    }

    private func logoutInternal() async {
        guard let sessions = sessions, let apiClient = apiClient else { return }
        stopHeartbeat()
        await push.unregisterCurrentToken(sessions: sessions, apiClient: apiClient)
        await sessions.logout()
        cachedVisitorId = await sessions.visitorId
        await syncLanguage()
        try? await push.registerCurrentToken(sessions: sessions, apiClient: apiClient)
        startHeartbeat()
        log("User logged out")
    }

    // MARK: - Presentation

    /// Present the messenger (conversations, tickets and help center).
    public static func present() {
        shared.presentIfReady { AnswelPresenter.shared.present(tab: .messages) }
    }

    /// Present the messenger (alias of `present()`).
    public static func presentMessenger() {
        present()
    }

    /// Present the help center.
    public static func presentHelpCenter() {
        shared.presentIfReady { AnswelPresenter.shared.present(tab: .help) }
    }

    /// Present the visitor's tickets.
    public static func presentTickets() {
        shared.presentIfReady { AnswelPresenter.shared.present(tab: .tickets) }
    }

    /// Present one conversation.
    public static func presentConversation(id: String) {
        shared.presentIfReady { AnswelPresenter.shared.present(tab: .messages, conversationId: id) }
    }

    /// Present one ticket.
    public static func presentTicket(id: String) {
        shared.presentIfReady { AnswelPresenter.shared.present(tab: .tickets, ticketId: id) }
    }

    /// Present a mobile carousel by ID.
    public static func presentCarousel(id: String) {
        shared.presentIfReady { AnswelPresenter.shared.presentCarousel(id: id) }
    }

    /// Dismiss the answel screens.
    public static func dismiss() {
        AnswelPresenter.shared.dismiss()
    }

    private func presentIfReady(_ action: () -> Void) {
        guard isInitialized else {
            log("SDK not initialized. Call initialize() first.", level: .error)
            return
        }
        action()
    }

    // MARK: - Push notifications

    /// Ask for the notification permission and register for remote notifications.
    /// Then pass the APNs token to `setDeviceToken(_:)`.
    public static func registerForPush() async throws {
        _ = try shared.requireSessions()
        try await shared.push.requestAuthorization()
    }

    /// Give the APNs device token to answel.
    /// Call it from `application(_:didRegisterForRemoteNotificationsWithDeviceToken:)`.
    public static func setDeviceToken(_ deviceToken: Data) async throws {
        let sessions = try shared.requireSessions()
        guard let apiClient = shared.apiClient else { throw AnswelError.notInitialized }
        try await shared.push.register(deviceToken: deviceToken, sessions: sessions, apiClient: apiClient)
    }

    /// Open the answel screen a notification points to.
    /// Call it from `userNotificationCenter(_:didReceive:withCompletionHandler:)`.
    /// - Returns: true if the notification came from answel.
    @discardableResult
    public static func handlePushNotification(userInfo: [AnyHashable: Any]) -> Bool {
        guard shared.isInitialized, let route = AnswelPushRoute.from(userInfo: userInfo) else {
            return false
        }
        switch route {
        case .conversation(let id):
            AnswelPresenter.shared.present(tab: .messages, conversationId: id)
        case .ticket(let id):
            AnswelPresenter.shared.present(tab: .tickets, ticketId: id)
        case .carousel(let id):
            AnswelPresenter.shared.presentCarousel(id: id)
        }
        return true
    }

    // MARK: - State

    /// True once `initialize` succeeded.
    public static var isReady: Bool {
        shared.isInitialized
    }

    /// The current visitor ID.
    public static var visitorId: String? {
        shared.cachedVisitorId
    }

    /// The theme in use: the app's theme, else one built from the workspace color.
    public static var theme: AnswelTheme {
        if let theme = shared.config?.theme {
            return theme
        }
        if let hex = shared.messengerSettings?.primaryColor, let color = Color(answelHex: hex) {
            let base = AnswelTheme(primaryColor: color)
            return AnswelTheme(
                primaryColor: color,
                userMessageColor: base.brandFill,
                userMessageTextColor: base.onBrandFill
            )
        }
        return AnswelTheme()
    }

    /// The workspace logo, when it set one.
    static var logoURL: URL? {
        guard let logo = shared.messengerSettings?.logo, !logo.isEmpty else { return nil }
        return URL(string: logo)
    }

    /// Light or dark as the workspace chose, else the device setting.
    static var interfaceStyle: UIUserInterfaceStyle {
        switch shared.messengerSettings?.themeMode {
        case "light": return .light
        case "dark": return .dark
        default: return .unspecified
        }
    }

    /// False when the workspace turned the messenger off for mobile apps.
    static var isMobileEnabled: Bool {
        shared.messengerSettings?.mobileEnabled ?? true
    }

    static var strings: AnswelStrings {
        AnswelStrings(language: shared.language)
    }

    // MARK: - Internal access for the screens

    /// Runs a visitor call with a valid session.
    static func withSession<T>(_ body: @Sendable (AnswelAPIClient, VisitorSession) async throws -> T) async throws -> T {
        let sessions = try shared.requireSessions()
        guard let apiClient = shared.apiClient else { throw AnswelError.notInitialized }
        return try await sessions.run { session in
            try await body(apiClient, session)
        }
    }

    static var languageCode: String {
        shared.language.rawValue
    }

    private func requireSessions() throws -> SessionManager {
        guard isInitialized, let sessions = sessions else {
            log("SDK not initialized. Call initialize() first.", level: .error)
            throw AnswelError.notInitialized
        }
        return sessions
    }

    // MARK: - Heartbeat

    private func startHeartbeat() {
        stopHeartbeat()
        heartbeatTimer = Timer.scheduledTimer(withTimeInterval: Self.heartbeatInterval, repeats: true) { _ in
            Task { @MainActor in
                await Answel.shared.sendHeartbeat()
            }
        }
        Task { await sendHeartbeat() }
    }

    private func stopHeartbeat() {
        heartbeatTimer?.invalidate()
        heartbeatTimer = nil
    }

    private func sendHeartbeat() async {
        guard let sessions = sessions, let apiClient = apiClient else { return }
        do {
            try await sessions.run { session in
                try await apiClient.heartbeat(visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            cachedVisitorId = await sessions.visitorId
        } catch {
            log("Heartbeat failed: \(error)", level: .warning)
        }
    }

    // MARK: - Logging

    func log(_ message: String, level: LogLevel = .info) {
        guard config?.debug == true else { return }
        print("[AnswelSDK] [\(level.rawValue.uppercased())] \(message)")
    }

    enum LogLevel: String {
        case info
        case warning
        case error
    }

    // MARK: - Reset (tests)

    /// Reset the SDK state. For tests only.
    public static func reset() async {
        await shared.resetInternal()
    }

    private func resetInternal() async {
        stopHeartbeat()
        AnswelPresenter.shared.dismiss()
        if let sessions = sessions {
            await sessions.reset()
        }
        apiClient = nil
        sessions = nil
        config = nil
        messengerSettings = nil
        language = .en
        cachedVisitorId = nil
        isInitialized = false
    }
}

extension Color {
    /// "#792cd4" or "792cd4".
    init?(answelHex hex: String) {
        var string = hex.trimmingCharacters(in: .whitespaces)
        if string.hasPrefix("#") {
            string.removeFirst()
        }
        guard string.count == 6, let value = UInt32(string, radix: 16) else {
            return nil
        }
        self.init(
            red: Double((value >> 16) & 0xFF) / 255,
            green: Double((value >> 8) & 0xFF) / 255,
            blue: Double(value & 0xFF) / 255
        )
    }
}

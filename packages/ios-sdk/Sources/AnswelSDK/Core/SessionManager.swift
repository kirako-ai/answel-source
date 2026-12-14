import Foundation
import Security

/// A visitor session: the visitor, the signed session token and the device session id.
struct VisitorSession: Sendable {
    let visitorId: String
    let sessionToken: String
    let sessionId: String
}

/// Boots, refreshes and resets the widget session of this device (`widgetSessions:*`), with the
/// same rules as `@answel/sdk-core`: a device session id kept in the keychain, a signed session
/// token sent with every visitor call, a new session at logout.
actor SessionManager {
    private let apiClient: AnswelAPIClient
    private let device: DeviceInfo
    private let keychain = KeychainHelper()
    private let debug: Bool

    private(set) var sessionId: String
    private(set) var visitorId: String?
    private var sessionToken: String?
    private var expiresAt: Double?
    private var currentUser: AnswelUser?

    private static let sessionIdKey = "answel_session_id"
    /// Refresh the token when it expires within this delay.
    private static let refreshMarginMs: Double = 5 * 60 * 1000

    init(apiClient: AnswelAPIClient, device: DeviceInfo, debug: Bool) {
        self.apiClient = apiClient
        self.device = device
        self.debug = debug
        self.sessionId = keychain.get(Self.sessionIdKey) ?? Self.generateSessionId()
    }

    /// Boots the session of this device, reusing the device session id kept in the keychain.
    func start() async throws {
        keychain.set(sessionId, forKey: Self.sessionIdKey)
        try await boot()
    }

    /// The current session, refreshed when its token is about to expire. A token the backend no
    /// longer accepts is replaced by a new boot on the same device session id.
    func validSession() async throws -> VisitorSession {
        guard let token = sessionToken, let visitorId = visitorId else {
            try await boot()
            return try currentSession()
        }
        let nowMs = Date().timeIntervalSince1970 * 1000
        if let expiresAt = expiresAt, expiresAt - nowMs < Self.refreshMarginMs {
            do {
                let refreshed = try await apiClient.refreshSession(sessionToken: token)
                sessionToken = refreshed.sessionToken
                self.expiresAt = refreshed.expiresAt
            } catch let error as AnswelError where error.isSessionError {
                try await boot()
            }
            return try currentSession()
        }
        return VisitorSession(visitorId: visitorId, sessionToken: token, sessionId: sessionId)
    }

    /// Runs a visitor call with a valid session, and once more with a new session if the backend
    /// refused the token (expired or revoked).
    func run<T>(_ body: @Sendable (VisitorSession) async throws -> T) async throws -> T {
        let session = try await validSession()
        do {
            return try await body(session)
        } catch let error as AnswelError where error.isSessionError {
            try await boot()
            return try await body(try currentSession())
        }
    }

    /// Identifies the visitor. With a verified identity the backend can merge this visitor into the
    /// existing contact (#264): the session then follows the contact it returns.
    func identify(user: AnswelUser) async throws {
        currentUser = user
        let returned = try await run { session in
            try await self.apiClient.identifyVisitor(
                visitorId: session.visitorId,
                sessionToken: session.sessionToken,
                user: user,
                device: self.device
            )
        }
        if let returned = returned {
            visitorId = returned.id
        }
    }

    /// Revokes the session and boots a new anonymous one with a new device session id.
    func logout() async {
        if let token = sessionToken {
            try? await apiClient.revokeSession(sessionToken: token)
        }
        currentUser = nil
        sessionToken = nil
        expiresAt = nil
        visitorId = nil
        sessionId = Self.generateSessionId()
        keychain.set(sessionId, forKey: Self.sessionIdKey)
        do {
            try await boot()
        } catch {
            log("New session after logout failed: \(error)")
        }
    }

    /// Forgets everything (tests).
    func reset() {
        keychain.delete(Self.sessionIdKey)
        sessionToken = nil
        expiresAt = nil
        visitorId = nil
        currentUser = nil
        sessionId = Self.generateSessionId()
    }

    private func boot() async throws {
        let result = try await apiClient.bootSession(sessionId: sessionId, device: device, user: currentUser)
        visitorId = result.visitor.id
        sessionToken = result.sessionToken
        expiresAt = result.expiresAt
        log("Session booted for visitor \(result.visitor.id)")
    }

    private func currentSession() throws -> VisitorSession {
        guard let visitorId = visitorId, let token = sessionToken else {
            throw AnswelError.noVisitor
        }
        return VisitorSession(visitorId: visitorId, sessionToken: token, sessionId: sessionId)
    }

    private func log(_ message: String) {
        if debug {
            print("[AnswelSDK] \(message)")
        }
    }

    private static func generateSessionId() -> String {
        UUID().uuidString.lowercased()
    }
}

// MARK: - Keychain

private final class KeychainHelper {
    private let service = "com.answel.sdk"

    func get(_ key: String) -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne,
        ]

        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)

        guard status == errSecSuccess,
              let data = result as? Data,
              let string = String(data: data, encoding: .utf8) else {
            return nil
        }

        return string
    }

    func set(_ value: String, forKey key: String) {
        guard let data = value.data(using: .utf8) else { return }

        delete(key)

        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]

        SecItemAdd(query as CFDictionary, nil)
    }

    func delete(_ key: String) {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: key,
        ]

        SecItemDelete(query as CFDictionary)
    }
}

import Foundation
import UserNotifications
import UIKit

/// Where an answel notification leads when the user taps it.
enum AnswelPushRoute: Equatable {
    case conversation(String)
    case ticket(String)
    case carousel(String)

    /// Reads the answel data of a notification. The backend puts it at the top of the payload
    /// (`conversationId`, `ticketId`, `carouselId`); Expo nests it under `body`, older payloads
    /// under `answel`.
    static func from(userInfo: [AnyHashable: Any]) -> AnswelPushRoute? {
        let candidates: [[AnyHashable: Any]] = [
            userInfo,
            userInfo["body"] as? [AnyHashable: Any],
            userInfo["data"] as? [AnyHashable: Any],
            userInfo["answel"] as? [AnyHashable: Any],
        ].compactMap { $0 }

        for data in candidates {
            if let id = data["conversationId"] as? String, !id.isEmpty {
                return .conversation(id)
            }
            if let id = data["ticketId"] as? String, !id.isEmpty {
                return .ticket(id)
            }
            if let id = data["carouselId"] as? String, !id.isEmpty {
                return .carousel(id)
            }
        }
        return nil
    }
}

/// Registers the device for push notifications and gives its APNs token to the backend
/// (`visitorPushTokens:register`, platform "ios", provider "apns", with its APNs environment).
///
/// The token is the native APNs token in hexadecimal, not an Expo token: the backend sends
/// native tokens directly to APNs with the workspace's key (#311).
actor PushNotificationManager {
    private var apnsToken: String?

    func requestAuthorization() async throws {
        let center = UNUserNotificationCenter.current()
        let granted = try await center.requestAuthorization(options: [.alert, .badge, .sound])

        guard granted else {
            throw AnswelError.pushNotificationsFailed(
                NSError(domain: "AnswelSDK", code: -1, userInfo: [
                    NSLocalizedDescriptionKey: "User denied push notification permission",
                ])
            )
        }

        await MainActor.run {
            UIApplication.shared.registerForRemoteNotifications()
        }
    }

    /// Keeps the token and registers it for the current visitor.
    func register(deviceToken: Data, sessions: SessionManager, apiClient: AnswelAPIClient) async throws {
        let token = Self.hexString(deviceToken)
        apnsToken = token
        try await registerCurrentToken(sessions: sessions, apiClient: apiClient)
    }

    /// Registers the kept token for the current visitor (after a logout, the visitor changes).
    func registerCurrentToken(sessions: SessionManager, apiClient: AnswelAPIClient) async throws {
        guard let token = apnsToken else { return }
        let apnsEnvironment = Self.detectAPNsEnvironment()
        try await sessions.run { session in
            try await apiClient.registerPushToken(
                visitorId: session.visitorId,
                sessionToken: session.sessionToken,
                token: token,
                apnsEnvironment: apnsEnvironment
            )
        }
    }

    /// Determines whether the running binary receives sandbox or production APNs tokens.
    /// Reads `aps-environment` from the embedded provisioning profile when present, and falls
    /// back to build configuration (App Store / TestFlight builds omit the profile).
    static func detectAPNsEnvironment(provisioningData: Data? = nil) -> String {
        let profileData: Data? = provisioningData ?? {
            guard let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision") else {
                return nil
            }
            return try? Data(contentsOf: url)
        }()

        if let data = profileData,
           let content = String(data: data, encoding: .isoLatin1),
           let startRange = content.range(of: "<?xml"),
           let endRange = content.range(of: "</plist>") {
            let plistString = String(content[startRange.lowerBound..<endRange.upperBound])
            if let plistData = plistString.data(using: .utf8),
               let plist = try? PropertyListSerialization.propertyList(from: plistData, format: nil) as? [String: Any],
               let entitlements = plist["Entitlements"] as? [String: Any],
               let apsEnv = entitlements["aps-environment"] as? String {
                if apsEnv == "development" {
                    return "sandbox"
                }
                if apsEnv == "production" {
                    return "production"
                }
            }
        }

        #if targetEnvironment(simulator) || DEBUG
        return "sandbox"
        #else
        return "production"
        #endif
    }

    /// Detaches the token from the current visitor, before a logout.
    func unregisterCurrentToken(sessions: SessionManager, apiClient: AnswelAPIClient) async {
        guard let token = apnsToken else { return }
        _ = try? await sessions.run { session in
            try await apiClient.unregisterPushToken(
                visitorId: session.visitorId,
                sessionToken: session.sessionToken,
                token: token
            )
        }
    }

    static func hexString(_ data: Data) -> String {
        data.map { String(format: "%02x", $0) }.joined()
    }
}

import Foundation
import UIKit

/// Calls the answel backend through the Convex HTTP API (`/api/query`, `/api/mutation`,
/// `/api/action`). The calls, their arguments and the session rules are the same as
/// `@answel/sdk-core`, used by the widget and the React Native SDK.
final class AnswelAPIClient: @unchecked Sendable {
    enum FunctionKind: String {
        case query
        case mutation
        case action
    }

    let workspaceId: String
    private let baseURL: URL
    private let session: URLSession
    private let debug: Bool
    private let decoder = JSONDecoder()

    init(workspaceId: String, baseURL: URL, session: URLSession = .shared, debug: Bool = false) {
        self.workspaceId = workspaceId
        self.baseURL = baseURL
        self.session = session
        self.debug = debug
    }

    // MARK: - Sessions

    func bootSession(sessionId: String, device: DeviceInfo, user: AnswelUser?) async throws -> BootSessionResponse {
        var args: [String: Any?] = [
            "workspaceId": workspaceId,
            "sessionId": sessionId,
            "device": device.toDictionary(),
            "clientPlatform": "ios",
            "clientType": "mobile_sdk",
            "clientVersion": Answel.sdkVersion,
            "clientIdentifier": "AnswelSDK-iOS",
        ]
        if let user = user {
            args["email"] = user.email
            args["name"] = user.name
            args["externalUserId"] = user.userId
            args["userHash"] = user.userHash
        }
        return try await call(.mutation, "widgetSessions:boot", args)
    }

    func refreshSession(sessionToken: String) async throws -> RefreshSessionResponse {
        try await call(.mutation, "widgetSessions:refresh", ["sessionToken": sessionToken])
    }

    func revokeSession(sessionToken: String) async throws {
        try await callIgnoringValue(.mutation, "widgetSessions:revoke", ["sessionToken": sessionToken])
    }

    // MARK: - Visitors

    /// Returns the visitor of the session after identification: with a verified identity it can be
    /// the existing contact this visitor was merged into (#264).
    func identifyVisitor(visitorId: String, sessionToken: String, user: AnswelUser, device: DeviceInfo) async throws -> VisitorRef? {
        var customAttributes: [String: Any] = [:]
        if let company = user.company {
            customAttributes["company"] = company
        }
        for (key, value) in user.customAttributes ?? [:] {
            customAttributes[key] = value
        }
        let args: [String: Any?] = [
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "email": user.email,
            "name": user.name,
            "externalUserId": user.userId,
            "userHash": user.userHash,
            "device": device.toDictionary(),
            "clientPlatform": "ios",
            "customAttributes": customAttributes.isEmpty ? nil : customAttributes,
        ]
        return try await callOptional(.mutation, "visitors:identify", args)
    }

    func heartbeat(visitorId: String, sessionToken: String) async throws {
        try await callIgnoringValue(.mutation, "visitors:heartbeat", [
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "clientPlatform": "ios",
        ])
    }

    /// Records the language the SDK speaks to the visitor (#22): the server translates the team's
    /// replies into it (#69).
    func setLanguage(visitorId: String, sessionToken: String, language: String) async throws {
        try await callIgnoringValue(.mutation, "visitors:setLanguage", [
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "language": language,
        ])
    }

    // MARK: - Events

    func trackEvent(visitorId: String, sessionToken: String, sessionId: String, name: String, properties: [String: Any]?) async throws {
        try await callIgnoringValue(.mutation, "events:track", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "sessionId": sessionId,
            "name": name,
            "properties": properties,
        ])
    }

    // MARK: - Settings

    func getMessengerSettings() async throws -> MessengerSettings {
        try await call(.query, "messengerSettings:getPublicSettings", ["workspaceId": workspaceId])
    }

    func getAISettings() async throws -> PublicAgentSettings {
        try await call(.query, "aiAgent:getPublicSettings", ["workspaceId": workspaceId])
    }

    func getVisitorAgentSettings() async throws -> PublicAgentSettings {
        try await call(.query, "visitorAgent:getPublicSettings", ["workspaceId": workspaceId])
    }

    // MARK: - Conversations

    func listConversations(visitorId: String, sessionToken: String) async throws -> [ConversationData] {
        try await call(.query, "conversations:listByVisitor", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func createConversation(visitorId: String, sessionToken: String) async throws -> ConversationData {
        try await call(.mutation, "conversations:createForVisitor", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func listMessages(conversationId: String, visitorId: String, sessionToken: String) async throws -> [MessageData] {
        try await call(.query, "messages:list", [
            "conversationId": conversationId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func sendMessage(conversationId: String, visitorId: String, sessionToken: String, content: String) async throws {
        try await callIgnoringValue(.mutation, "messages:send", [
            "conversationId": conversationId,
            "senderId": visitorId,
            "senderType": "visitor",
            "content": content,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func markAsRead(conversationId: String, visitorId: String, sessionToken: String) async throws {
        try await callIgnoringValue(.mutation, "conversations:markAsRead", [
            "id": conversationId,
            "readerType": "visitor",
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    /// Asks the AI agent to answer the visitor's last message, as the widget does after sending.
    func generateAIResponse(conversationId: String, visitorId: String, sessionToken: String, query: String, history: [MessageData]) async throws {
        let conversationHistory: [[String: Any]] = history.map { message in
            [
                "role": message.isFromVisitor ? "user" : "assistant",
                "content": message.content,
            ]
        }
        try await callIgnoringValue(.action, "aiAgentActions:generateResponse", [
            "workspaceId": workspaceId,
            "conversationId": conversationId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "query": query,
            "conversationHistory": conversationHistory,
        ])
    }

    func handoffToHuman(conversationId: String, visitorId: String, sessionToken: String, reason: String) async throws {
        try await callIgnoringValue(.mutation, "aiAgent:handoffToHuman", [
            "conversationId": conversationId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "reason": reason,
        ])
    }

    // MARK: - Help center

    func listArticles(visitorId: String, sessionToken: String, language: String) async throws -> [ArticleData] {
        try await call(.query, "articles:listForVisitor", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "language": language,
        ])
    }

    func searchArticles(visitorId: String, sessionToken: String, query: String, language: String) async throws -> [ArticleData] {
        try await call(.query, "articles:searchForVisitor", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "query": query,
            "language": language,
        ])
    }

    // MARK: - Tickets

    func listTickets(visitorId: String, sessionToken: String) async throws -> [TicketData] {
        try await call(.query, "tickets:listByVisitor", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func createTicket(visitorId: String, sessionToken: String, subject: String, description: String?) async throws -> String {
        try await call(.mutation, "tickets:create", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "subject": subject,
            "description": description,
        ])
    }

    func getTicket(ticketId: String, visitorId: String, sessionToken: String) async throws -> TicketData? {
        try await callOptional(.query, "tickets:get", [
            "id": ticketId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func listTicketComments(ticketId: String, visitorId: String, sessionToken: String) async throws -> [TicketCommentData] {
        try await call(.query, "tickets:getComments", [
            "ticketId": ticketId,
            "includeInternal": false,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func addTicketComment(ticketId: String, visitorId: String, sessionToken: String, content: String) async throws {
        try await callIgnoringValue(.mutation, "tickets:addComment", [
            "ticketId": ticketId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "content": content,
        ])
    }

    // MARK: - Carousels

    func listActiveCarousels(visitorId: String, sessionToken: String) async throws -> [CarouselData] {
        try await call(.query, "carousels:listActive", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
        ])
    }

    func recordCarouselImpression(carouselId: String, visitorId: String, sessionToken: String, action: String, screenIndex: Int?) async throws {
        try await callIgnoringValue(.mutation, "carousels:recordImpression", [
            "carouselId": carouselId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "action": action,
            "screenIndex": screenIndex,
        ])
    }

    // MARK: - Push notifications

    func registerPushToken(visitorId: String, sessionToken: String, token: String, apnsEnvironment: String) async throws {
        try await callIgnoringValue(.mutation, "visitorPushTokens:register", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "token": token,
            "platform": "ios",
            "provider": "apns",
            "apnsEnvironment": apnsEnvironment,
        ])
    }

    func unregisterPushToken(visitorId: String, sessionToken: String, token: String) async throws {
        try await callIgnoringValue(.mutation, "visitorPushTokens:unregister", [
            "workspaceId": workspaceId,
            "visitorId": visitorId,
            "sessionToken": sessionToken,
            "token": token,
        ])
    }

    // MARK: - HTTP

    func call<T: Decodable>(_ kind: FunctionKind, _ path: String, _ args: [String: Any?]) async throws -> T {
        guard let value: T = try await callOptional(kind, path, args) else {
            throw AnswelError.invalidResponse
        }
        return value
    }

    func callIgnoringValue(_ kind: FunctionKind, _ path: String, _ args: [String: Any?]) async throws {
        let _: IgnoredValue? = try await callOptional(kind, path, args)
    }

    func callOptional<T: Decodable>(_ kind: FunctionKind, _ path: String, _ args: [String: Any?]) async throws -> T? {
        let data = try await post(kind, path, args)
        let envelope: ConvexEnvelope<T>
        do {
            envelope = try decoder.decode(ConvexEnvelope<T>.self, from: data)
        } catch {
            log("Could not decode the response of \(path): \(error)")
            throw AnswelError.invalidResponse
        }
        if envelope.status == "success" {
            return envelope.value
        }
        let message = envelope.errorData?.message ?? envelope.errorMessage ?? "Server error"
        log("\(path) failed: \(envelope.errorData?.code ?? "-") \(message)")
        throw AnswelError.server(code: envelope.errorData?.code, message: message)
    }

    private func post(_ kind: FunctionKind, _ path: String, _ args: [String: Any?]) async throws -> Data {
        let url = baseURL.appendingPathComponent("api").appendingPathComponent(kind.rawValue)
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try Self.requestBody(path: path, args: args)

        let data: Data
        let response: URLResponse
        do {
            (data, response) = try await session.data(for: request)
        } catch {
            throw AnswelError.networkError(error)
        }
        guard let httpResponse = response as? HTTPURLResponse else {
            throw AnswelError.invalidResponse
        }
        // Convex answers 200 for function errors too, with `status: "error"` in the body.
        guard (200...299).contains(httpResponse.statusCode) || httpResponse.statusCode == 400 || httpResponse.statusCode == 560 else {
            throw AnswelError.networkError(NSError(domain: "AnswelSDK", code: httpResponse.statusCode))
        }
        return data
    }

    /// The JSON body of a Convex HTTP API call. `nil` arguments are left out, as `undefined` in
    /// JavaScript: the backend validators refuse `null` for optional arguments.
    static func requestBody(path: String, args: [String: Any?]) throws -> Data {
        var compacted: [String: Any] = [:]
        for (key, value) in args {
            if let value = value {
                compacted[key] = value
            }
        }
        let body: [String: Any] = ["path": path, "args": compacted, "format": "json"]
        return try JSONSerialization.data(withJSONObject: body)
    }

    private func log(_ message: String) {
        if debug {
            print("[AnswelSDK] \(message)")
        }
    }
}

// MARK: - Convex envelope

struct ConvexEnvelope<T: Decodable>: Decodable {
    let status: String
    let value: T?
    let errorMessage: String?
    let errorData: ConvexErrorData?

    enum CodingKeys: String, CodingKey {
        case status, value, errorMessage, errorData
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        status = try container.decode(String.self, forKey: .status)
        errorMessage = try container.decodeIfPresent(String.self, forKey: .errorMessage)
        // errorData is an object for answel errors, but can be anything for other errors.
        errorData = try? container.decodeIfPresent(ConvexErrorData.self, forKey: .errorData)
        value = status == "success" ? try container.decodeIfPresent(T.self, forKey: .value) : nil
    }
}

struct ConvexErrorData: Decodable {
    let code: String?
    let message: String?
}

/// Decodes any JSON value without reading it.
struct IgnoredValue: Decodable {
    init(from decoder: Decoder) throws {}
}

// MARK: - Responses

struct BootSessionResponse: Decodable {
    let visitor: VisitorRef
    let sessionToken: String
    let expiresAt: Double
}

struct RefreshSessionResponse: Decodable {
    let sessionToken: String
    let expiresAt: Double
}

struct VisitorRef: Decodable {
    let id: String

    enum CodingKeys: String, CodingKey {
        case id = "_id"
    }
}

struct MessengerSettings: Decodable {
    let primaryColor: String?
    let welcomeMessage: String?
    let defaultLanguage: String?
    let supportedLanguages: [String]?
    let mobileEnabled: Bool?
    /// "light", "dark" or "system".
    let themeMode: String?
    let logo: String?
}

struct PublicAgentSettings: Decodable {
    let enabled: Bool?
}

// MARK: - Data types

public struct ConversationData: Decodable, Identifiable {
    public let id: String
    public let status: String?
    public let lastMessage: MessageData?
    public let lastMessageAt: Double?
    public let createdAt: Double
    public let unreadByVisitor: Double?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case status, lastMessage, lastMessageAt, createdAt, unreadByVisitor
    }

    public var isClosed: Bool {
        status == "closed"
    }
}

public struct MessageData: Decodable, Identifiable, Equatable {
    public let id: String
    public let conversationId: String
    public let senderId: String
    public let senderType: String
    public let content: String
    public let createdAt: Double

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case conversationId, senderId, senderType, content, createdAt
    }

    public var isFromVisitor: Bool {
        senderType == "visitor"
    }
}

public struct ArticleData: Decodable, Identifiable {
    public let id: String
    public let title: String
    public let content: String
    public let slug: String

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case title, content, slug
    }
}

public struct TicketData: Decodable, Identifiable {
    public let id: String
    public let subject: String
    /// Set when answel filled the subject in: the SDK words it in the visitor's language.
    public let defaultSubject: Bool?
    public let description: String?
    public let status: String
    public let createdAt: Double
    public let updatedAt: Double

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case subject, defaultSubject, description, status, createdAt, updatedAt
    }

    public var isResolved: Bool {
        status == "resolved"
    }
}

public struct TicketCommentData: Decodable, Identifiable {
    public let id: String
    public let authorType: String
    public let content: String
    public let createdAt: Double
    /// "resolved": `content` is the resolution summary.
    public let systemEvent: String?

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case authorType, content, createdAt, systemEvent
    }
}

public struct CarouselData: Decodable, Identifiable {
    public let id: String
    public let name: String
    public let screens: [CarouselScreen]

    enum CodingKeys: String, CodingKey {
        case id = "_id"
        case name, screens
    }
}

public struct CarouselScreen: Decodable, Identifiable {
    public let id: String
    public let title: String?
    public let body: String?
    public let imageUrl: String?
    public let buttons: [CarouselButton]?
}

public struct CarouselButton: Decodable {
    public let text: String
    /// "url", "dismiss", "next" or "deeplink".
    public let action: String
    public let url: String?
    public let deepLink: String?
}

// MARK: - Device

struct DeviceInfo {
    let os: String
    let platform: String
    let deviceType: String

    @MainActor
    static func current() -> DeviceInfo {
        DeviceInfo(
            os: "iOS \(UIDevice.current.systemVersion)",
            platform: "ios",
            deviceType: UIDevice.current.userInterfaceIdiom == .pad ? "tablet" : "mobile"
        )
    }

    /// Only the fields the backend accepts (`browser`, `os`, `deviceType`, `platform`).
    func toDictionary() -> [String: Any] {
        ["os": os, "platform": platform, "deviceType": deviceType]
    }
}

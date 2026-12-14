import XCTest
@testable import AnswelSDK

/// Runs the SDK against a real answel backend (a test deployment, never production).
///
/// Skipped unless both variables are set; with xcodebuild, prefix them with `TEST_RUNNER_`:
///
///     TEST_RUNNER_ANSWEL_TEST_CONVEX_URL=https://<test deployment>.convex.cloud \
///     TEST_RUNNER_ANSWEL_TEST_WORKSPACE_ID=<test workspace id> \
///     xcodebuild test -scheme AnswelSDK -destination 'platform=iOS Simulator,name=<simulator>'
///
/// It writes a conversation, a ticket and a push token in that workspace: use a throwaway one.
@MainActor
final class BackendIntegrationTests: XCTestCase {

    private var convexUrl: String?
    private var workspaceId: String?

    override func setUp() async throws {
        let environment = ProcessInfo.processInfo.environment
        convexUrl = environment["ANSWEL_TEST_CONVEX_URL"]
        workspaceId = environment["ANSWEL_TEST_WORKSPACE_ID"]
        try XCTSkipIf(convexUrl == nil || workspaceId == nil, "ANSWEL_TEST_CONVEX_URL and ANSWEL_TEST_WORKSPACE_ID are not set")
        await Answel.reset()
    }

    override func tearDown() async throws {
        await Answel.reset()
    }

    func testVisitorJourney() async throws {
        try await Answel.initialize(workspaceId: workspaceId!, convexUrl: convexUrl!, language: "fr")
        let firstVisitor = try XCTUnwrap(Answel.visitorId)

        try await Answel.identify(user: AnswelUser(userId: "ios-sdk-it-\(UUID().uuidString)", email: "ios-sdk-it@test.example.com", name: "iOS SDK"))
        try await Answel.trackEvent("ios_sdk_integration", properties: ["step": 1])

        // Chat
        let conversation = try await Answel.withSession { api, session in
            try await api.createConversation(visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        try await Answel.withSession { api, session in
            try await api.sendMessage(conversationId: conversation.id, visitorId: session.visitorId, sessionToken: session.sessionToken, content: "Bonjour depuis le SDK iOS")
        }
        let messages = try await Answel.withSession { api, session in
            try await api.listMessages(conversationId: conversation.id, visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        XCTAssertTrue(messages.contains { $0.isFromVisitor && $0.content == "Bonjour depuis le SDK iOS" })
        try await Answel.withSession { api, session in
            try await api.markAsRead(conversationId: conversation.id, visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        let conversations = try await Answel.withSession { api, session in
            try await api.listConversations(visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        XCTAssertTrue(conversations.contains { $0.id == conversation.id })

        // Tickets
        let ticketId = try await Answel.withSession { api, session in
            try await api.createTicket(visitorId: session.visitorId, sessionToken: session.sessionToken, subject: "Ticket du SDK iOS", description: "Test")
        }
        try await Answel.withSession { api, session in
            try await api.addTicketComment(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken, content: "Un commentaire")
        }
        let ticket = try await Answel.withSession { api, session in
            try await api.getTicket(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        XCTAssertEqual(ticket?.subject, "Ticket du SDK iOS")
        let comments = try await Answel.withSession { api, session in
            try await api.listTicketComments(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        XCTAssertTrue(comments.contains { $0.content == "Un commentaire" })

        // Help center, settings, carousels
        _ = try await Answel.withSession { api, session in
            try await api.listArticles(visitorId: session.visitorId, sessionToken: session.sessionToken, language: "fr")
        }
        _ = try await Answel.withSession { api, session in
            try await api.searchArticles(visitorId: session.visitorId, sessionToken: session.sessionToken, query: "sdk", language: "fr")
        }
        _ = try await Answel.withSession { api, session in
            try await api.listActiveCarousels(visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        let api = try XCTUnwrap(Answel.shared.apiClient)
        _ = try await api.getAISettings()
        _ = try await api.getVisitorAgentSettings()

        // Push token, then logout: a new anonymous visitor, the token follows it
        try await Answel.setDeviceToken(Data((0..<32).map { _ in UInt8.random(in: 0...255) }))
        await Answel.logout()
        let secondVisitor = try XCTUnwrap(Answel.visitorId)
        XCTAssertNotEqual(firstVisitor, secondVisitor)
        let afterLogout = try await Answel.withSession { api, session in
            try await api.listConversations(visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        XCTAssertFalse(afterLogout.contains { $0.id == conversation.id }, "A new visitor must not see the previous user's conversations")
    }
}

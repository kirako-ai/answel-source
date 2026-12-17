import XCTest
@testable import AnswelSDK

// MARK: - Fake backend

/// Answers the Convex HTTP API calls of the SDK without network, and records them.
final class FakeBackend: URLProtocol {
    struct Call {
        let kind: String
        let path: String
        let args: [String: Any]
    }

    static var calls: [Call] = []
    static var bootCount = 0
    /// Returns the JSON envelope for a call.
    static var handler: (Call) -> [String: Any] = { _ in ["status": "success", "value": NSNull()] }

    static func reset() {
        calls = []
        bootCount = 0
        handler = { _ in ["status": "success", "value": NSNull()] }
    }

    static func session() -> URLSession {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [FakeBackend.self]
        return URLSession(configuration: configuration)
    }

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        let body = request.httpBody ?? Self.read(request.httpBodyStream)
        let json = (try? JSONSerialization.jsonObject(with: body)) as? [String: Any] ?? [:]
        let call = Call(
            kind: request.url?.lastPathComponent ?? "",
            path: json["path"] as? String ?? "",
            args: json["args"] as? [String: Any] ?? [:]
        )
        Self.calls.append(call)
        let data = (try? JSONSerialization.data(withJSONObject: Self.handler(call))) ?? Data()
        let response = HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: data)
        client?.urlProtocolDidFinishLoading(self)
    }

    override func stopLoading() {}

    private static func read(_ stream: InputStream?) -> Data {
        guard let stream = stream else { return Data() }
        stream.open()
        defer { stream.close() }
        var data = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while stream.hasBytesAvailable {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { break }
            data.append(buffer, count: count)
        }
        return data
    }

    /// The answers of a working backend.
    static func standardHandler() -> (Call) -> [String: Any] {
        return { call in
            switch call.path {
            case "widgetSessions:boot":
                bootCount += 1
                return ["status": "success", "value": [
                    "visitor": ["_id": "visitor-1", "sessionId": call.args["sessionId"] ?? ""],
                    "sessionToken": "wst_token_\(bootCount)",
                    "expiresAt": Date().timeIntervalSince1970 * 1000 + 24 * 3600 * 1000,
                ]]
            case "messengerSettings:getPublicSettings":
                return ["status": "success", "value": [
                    "primaryColor": "#792cd4",
                    "defaultLanguage": "en",
                    "supportedLanguages": ["en", "fr", "es", "de"],
                    "mobileEnabled": true,
                ]]
            default:
                return ["status": "success", "value": NSNull()]
            }
        }
    }
}

// MARK: - Tests

@MainActor
final class AnswelSDKTests: XCTestCase {

    override func setUp() async throws {
        await Answel.reset()
        FakeBackend.reset()
    }

    override func tearDown() async throws {
        await Answel.reset()
        FakeBackend.reset()
    }

    private func initializeWithFakeBackend(language: String? = nil) async throws {
        FakeBackend.handler = FakeBackend.standardHandler()
        try await Answel.shared.initializeInternal(
            AnswelConfig(workspaceId: "workspace-1", convexUrl: "https://example.convex.cloud", language: language),
            session: FakeBackend.session()
        )
    }

    // MARK: Session start

    func testInitializeBootsAMobileSessionWithTheBackendContract() async throws {
        try await initializeWithFakeBackend()

        let boot = try XCTUnwrap(FakeBackend.calls.first)
        XCTAssertEqual(boot.kind, "mutation")
        XCTAssertEqual(boot.path, "widgetSessions:boot")
        XCTAssertEqual(boot.args["workspaceId"] as? String, "workspace-1")
        XCTAssertEqual(boot.args["clientPlatform"] as? String, "ios")
        XCTAssertEqual(boot.args["clientType"] as? String, "mobile_sdk")
        XCTAssertEqual(boot.args["clientVersion"] as? String, Answel.sdkVersion)
        XCTAssertNotNil(boot.args["sessionId"] as? String)
        XCTAssertNil(boot.args["origin"], "A mobile SDK has no web origin (#290)")

        // The backend refuses unknown device fields: only os, platform, deviceType (and browser).
        let device = try XCTUnwrap(boot.args["device"] as? [String: Any])
        XCTAssertEqual(Set(device.keys), ["os", "platform", "deviceType"])
        XCTAssertEqual(device["platform"] as? String, "ios")

        XCTAssertTrue(Answel.isReady)
        XCTAssertEqual(Answel.visitorId, "visitor-1")
    }

    func testInitializeRecordsTheVisitorLanguage() async throws {
        try await initializeWithFakeBackend(language: "fr")

        let setLanguage = try XCTUnwrap(FakeBackend.calls.first { $0.path == "visitors:setLanguage" })
        XCTAssertEqual(setLanguage.args["language"] as? String, "fr")
        XCTAssertEqual(setLanguage.args["visitorId"] as? String, "visitor-1")
        XCTAssertEqual(setLanguage.args["sessionToken"] as? String, "wst_token_1")
        XCTAssertEqual(Answel.languageCode, "fr")
    }

    func testInitializeSurfacesTheBackendError() async throws {
        FakeBackend.handler = { _ in
            [
                "status": "error",
                "errorMessage": "[Request ID: x] Server Error",
                "errorData": ["code": "WORKSPACE_READ_ONLY", "message": "Widget unavailable"],
            ]
        }
        do {
            try await Answel.shared.initializeInternal(
                AnswelConfig(workspaceId: "workspace-1", convexUrl: "https://example.convex.cloud"),
                session: FakeBackend.session()
            )
            XCTFail("initialize should fail")
        } catch let error as AnswelError {
            XCTAssertEqual(error.code, "WORKSPACE_READ_ONLY")
        }
        XCTAssertFalse(Answel.isReady)
    }

    func testInitializeRefusesAnInsecureBackendAddress() async {
        do {
            try await Answel.shared.initializeInternal(
                AnswelConfig(workspaceId: "workspace-1", convexUrl: "http://example.convex.cloud"),
                session: FakeBackend.session()
            )
            XCTFail("initialize should fail")
        } catch {
            guard case AnswelError.invalidConfiguration = error else {
                return XCTFail("unexpected error \(error)")
            }
        }
        XCTAssertTrue(FakeBackend.calls.isEmpty)
    }

    // MARK: Visitor calls

    func testIdentifySendsTheUserHashAndFollowsTheMergedContact() async throws {
        try await initializeWithFakeBackend()
        let standard = FakeBackend.handler
        FakeBackend.handler = { call in
            if call.path == "visitors:identify" {
                return ["status": "success", "value": ["_id": "contact-9"]]
            }
            return standard(call)
        }

        try await Answel.identify(user: AnswelUser(userId: "u-1", email: "a@example.com", name: "Ada", company: "Acme", userHash: "hash-1", customAttributes: ["plan": "pro"]))

        let identify = try XCTUnwrap(FakeBackend.calls.first { $0.path == "visitors:identify" })
        XCTAssertEqual(identify.args["externalUserId"] as? String, "u-1")
        XCTAssertEqual(identify.args["userHash"] as? String, "hash-1")
        XCTAssertEqual(identify.args["sessionToken"] as? String, "wst_token_1")
        XCTAssertEqual(identify.args["clientPlatform"] as? String, "ios")
        let attributes = try XCTUnwrap(identify.args["customAttributes"] as? [String: Any])
        XCTAssertEqual(attributes["company"] as? String, "Acme")
        XCTAssertEqual(attributes["plan"] as? String, "pro")
        XCTAssertEqual(Answel.visitorId, "contact-9")
    }

    func testARefusedTokenBootsANewSessionAndRetriesOnce() async throws {
        FakeBackend.handler = FakeBackend.standardHandler()
        try await Answel.shared.initializeInternal(
            AnswelConfig(workspaceId: "workspace-1", convexUrl: "https://example.convex.cloud"),
            session: FakeBackend.session()
        )
        let standard = FakeBackend.handler
        var trackCalls = 0
        FakeBackend.handler = { call in
            if call.path == "events:track" {
                trackCalls += 1
                if trackCalls == 1 {
                    return ["status": "error", "errorMessage": "Server Error", "errorData": ["code": "NOT_AUTHENTICATED", "message": "Invalid session token"]]
                }
            }
            return standard(call)
        }

        try await Answel.trackEvent("purchase", properties: ["amount": 42])

        let tracks = FakeBackend.calls.filter { $0.path == "events:track" }
        XCTAssertEqual(tracks.count, 2)
        XCTAssertEqual(tracks[0].args["sessionToken"] as? String, "wst_token_1")
        XCTAssertEqual(tracks[1].args["sessionToken"] as? String, "wst_token_2")
        XCTAssertEqual(tracks[1].args["workspaceId"] as? String, "workspace-1")
        XCTAssertEqual((tracks[1].args["properties"] as? [String: Any])?["amount"] as? Int, 42)
        XCTAssertEqual(FakeBackend.bootCount, 2)
    }

    func testDeviceTokenIsRegisteredAsANativeAPNsToken() async throws {
        try await initializeWithFakeBackend()

        try await Answel.setDeviceToken(Data([0x0a, 0xff, 0x10]))

        let register = try XCTUnwrap(FakeBackend.calls.first { $0.path == "visitorPushTokens:register" })
        XCTAssertEqual(register.args["token"] as? String, "0aff10")
        XCTAssertEqual(register.args["platform"] as? String, "ios")
        XCTAssertEqual(register.args["provider"] as? String, "apns")
        XCTAssertEqual(register.args["apnsEnvironment"] as? String, "sandbox")
        XCTAssertEqual(register.args["workspaceId"] as? String, "workspace-1")
        XCTAssertEqual(register.args["sessionToken"] as? String, "wst_token_1")
    }

    func testCallsBeforeInitializeFail() async {
        do {
            try await Answel.trackEvent("x")
            XCTFail("trackEvent should fail")
        } catch {
            guard case AnswelError.notInitialized = error else {
                return XCTFail("unexpected error \(error)")
            }
        }
    }

    // MARK: Transport

    func testRequestBodyLeavesOutNilArguments() throws {
        let data = try AnswelAPIClient.requestBody(path: "messages:list", args: ["conversationId": "c-1", "visitorId": nil])
        let json = try XCTUnwrap(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        XCTAssertEqual(json["path"] as? String, "messages:list")
        XCTAssertEqual(json["format"] as? String, "json")
        let args = try XCTUnwrap(json["args"] as? [String: Any])
        XCTAssertEqual(Array(args.keys), ["conversationId"])
    }

    func testEnvelopeDecoding() throws {
        let success = try JSONDecoder().decode(ConvexEnvelope<[MessageData]>.self, from: Data("""
        {"status":"success","value":[{"_id":"m1","conversationId":"c1","senderId":"system","senderType":"bot","content":"Hi","createdAt":1797191028815.0,"attachments":[]}]}
        """.utf8))
        XCTAssertEqual(success.value?.first?.content, "Hi")
        XCTAssertEqual(success.value?.first?.isFromVisitor, false)

        let failure = try JSONDecoder().decode(ConvexEnvelope<IgnoredValue>.self, from: Data("""
        {"status":"error","errorMessage":"Server Error","errorData":"not an object"}
        """.utf8))
        XCTAssertEqual(failure.status, "error")
        XCTAssertNil(failure.errorData)
    }

    // MARK: Language

    func testLanguageFollowsTheWidgetRule() {
        XCTAssertEqual(AnswelLanguage.resolve(forced: "de", deviceLanguages: ["fr-FR"], supportedLanguages: ["en", "fr"], defaultLanguage: "en"), .de)
        XCTAssertEqual(AnswelLanguage.resolve(forced: nil, deviceLanguages: ["it-IT", "fr-FR"], supportedLanguages: ["en", "fr"], defaultLanguage: "en"), .fr)
        XCTAssertEqual(AnswelLanguage.resolve(forced: nil, deviceLanguages: ["es-ES"], supportedLanguages: ["en", "fr"], defaultLanguage: "fr"), .fr)
        XCTAssertEqual(AnswelLanguage.resolve(forced: "xx", deviceLanguages: [], supportedLanguages: nil, defaultLanguage: nil), .en)
    }

    func testTicketTextsInTheVisitorLanguage() throws {
        let ticket = try JSONDecoder().decode(TicketData.self, from: Data("""
        {"_id":"t1","subject":"Ticket from conversation","defaultSubject":true,"status":"resolved","createdAt":1,"updatedAt":2}
        """.utf8))
        let comment = try JSONDecoder().decode(TicketCommentData.self, from: Data("""
        {"_id":"c1","authorType":"system","content":"Fixed","createdAt":1,"systemEvent":"resolved"}
        """.utf8))
        let french = AnswelStrings(language: .fr)
        XCTAssertEqual(french.ticketSubject(ticket), "Ticket issu de la conversation")
        XCTAssertEqual(french.ticketComment(comment), "Ticket résolu : Fixed")
        XCTAssertTrue(ticket.isResolved)
    }

    // MARK: Push

    func testPushRoutes() {
        XCTAssertEqual(AnswelPushRoute.from(userInfo: ["conversationId": "c1", "type": "new_message"]), .conversation("c1"))
        XCTAssertEqual(AnswelPushRoute.from(userInfo: ["body": ["ticketId": "t1"]]), .ticket("t1"))
        XCTAssertEqual(AnswelPushRoute.from(userInfo: ["answel": ["carouselId": "k1"]]), .carousel("k1"))
        XCTAssertNil(AnswelPushRoute.from(userInfo: ["aps": ["alert": "Other app"]]))
    }

    func testHexToken() {
        XCTAssertEqual(PushNotificationManager.hexString(Data([0x00, 0xab, 0xcd, 0xef])), "00abcdef")
    }

    func testHexColor() {
        XCTAssertNotNil(Color(answelHex: "#792cd4"))
        XCTAssertNil(Color(answelHex: "purple"))
    }

    // Same rules as the widget (docs/design/widget-maquette-v1.html) and the React Native SDK.

    func testBrandColorsKeepAReadableClientColor() throws {
        let blue = try XCTUnwrap(AnswelRGB(hexString: "#2563eb"))
        let light = AnswelBrandColors(primary: blue, background: AnswelTokens.lightBackground, text: AnswelTokens.lightText, isDark: false)
        XCTAssertEqual(light.fill, blue)
        XCTAssertEqual(light.onFill, AnswelRGB.white)
        XCTAssertGreaterThanOrEqual(light.accent.contrast(with: AnswelTokens.lightBackground), 4.5)
    }

    func testBrandColorsReplaceAColorTooCloseToTheBackground() throws {
        let graphite = try XCTUnwrap(AnswelRGB(hexString: "#111317"))
        let dark = AnswelBrandColors(primary: graphite, background: AnswelTokens.darkBackground, text: AnswelTokens.darkText, isDark: true)
        XCTAssertEqual(dark.fill, AnswelTokens.darkText)
        XCTAssertEqual(dark.onFill, AnswelRGB.nearBlack)

        let yellow = try XCTUnwrap(AnswelRGB(hexString: "#facc15"))
        let light = AnswelBrandColors(primary: yellow, background: AnswelTokens.lightBackground, text: AnswelTokens.lightText, isDark: false)
        XCTAssertEqual(light.fill, AnswelTokens.lightText)
        let darkYellow = AnswelBrandColors(primary: yellow, background: AnswelTokens.darkBackground, text: AnswelTokens.darkText, isDark: true)
        XCTAssertEqual(darkYellow.fill, yellow)
        XCTAssertEqual(darkYellow.onFill, AnswelRGB.nearBlack)
    }

    func testBrandColorsWithoutAClientColorUseTheTextColor() {
        let brand = AnswelBrandColors(primary: nil, background: AnswelTokens.lightBackground, text: AnswelTokens.lightText, isDark: false)
        XCTAssertEqual(brand.fill, AnswelTokens.lightText)
        XCTAssertEqual(brand.onFill, AnswelRGB.white)
        XCTAssertNil(AnswelRGB(hexString: "purple"))
    }
}

import SwiftUI

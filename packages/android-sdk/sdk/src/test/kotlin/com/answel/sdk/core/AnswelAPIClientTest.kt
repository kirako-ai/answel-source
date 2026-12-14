package com.answel.sdk.core

import com.answel.sdk.AnswelUser
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class AnswelAPIClientTest {

    private lateinit var server: MockWebServer
    private lateinit var api: AnswelAPIClient
    private val device = DeviceInfo(os = "Android 15", deviceType = "mobile", appIdentifier = "com.example.app")

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        api = AnswelAPIClient("ws_1", ConvexHttpClient(server.url("/").toString()))
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    private fun success(value: String) = MockResponse().setBody("""{"status":"success","value":$value}""")

    private fun lastArgs(): Pair<String, JSONObject> {
        val body = JSONObject(server.takeRequest().body.readUtf8())
        return body.getString("path") to body.getJSONObject("args")
    }

    @Test
    fun `boot declares the android platform and resumes the stored visitor`() = runTest {
        server.enqueue(success("""{"visitor":{"_id":"v1"},"sessionToken":"wst_abc","expiresAt":1.8E12}"""))

        val result = api.bootSession("android_123", device, existingVisitorId = "v0")

        val (path, args) = lastArgs()
        assertEquals("widgetSessions:boot", path)
        assertEquals("ws_1", args.getString("workspaceId"))
        assertEquals("android_123", args.getString("sessionId"))
        assertEquals("android", args.getString("clientPlatform"))
        assertEquals("mobile_sdk", args.getString("clientType"))
        assertEquals("v0", args.getString("existingVisitorId"))
        assertEquals("android", args.getJSONObject("device").getString("platform"))
        assertFalse(args.has("origin"))
        assertEquals("v1", result.visitorId)
        assertEquals("wst_abc", result.sessionToken)
        assertEquals(1_800_000_000_000L, result.expiresAt)
    }

    @Test
    fun `identify sends the identity verification hash and returns the merged visitor`() = runTest {
        server.enqueue(success("""{"_id":"contact_9"}"""))

        val visitorId = api.identifyVisitor(
            "v1",
            "wst_abc",
            AnswelUser(userId = "u1", company = "Acme", customAttributes = mapOf("plan" to "pro"), userHash = "hmac"),
            device
        )

        val (path, args) = lastArgs()
        assertEquals("visitors:identify", path)
        assertEquals("u1", args.getString("externalUserId"))
        assertEquals("hmac", args.getString("userHash"))
        assertEquals("wst_abc", args.getString("sessionToken"))
        assertEquals("android", args.getString("clientPlatform"))
        assertEquals("Acme", args.getJSONObject("customAttributes").getString("company"))
        assertEquals("pro", args.getJSONObject("customAttributes").getString("plan"))
        assertEquals("contact_9", visitorId)
    }

    @Test
    fun `push token is registered for the visitor session`() = runTest {
        server.enqueue(success("""{"tokenId":"t1","status":"created"}"""))

        api.registerPushToken("v1", "wst_abc", "fcm-token")

        val (path, args) = lastArgs()
        assertEquals("visitorPushTokens:register", path)
        assertEquals("fcm-token", args.getString("token"))
        assertEquals("android", args.getString("platform"))
        assertEquals("fcm", args.getString("provider"))
        assertEquals("wst_abc", args.getString("sessionToken"))
        assertEquals("ws_1", args.getString("workspaceId"))
    }

    @Test
    fun `conversations and messages are read as the visitor sees them`() = runTest {
        server.enqueue(
            success(
                """[{"_id":"c1","status":"open","lastMessageAt":1700000000000,"unreadByVisitor":2,"lastMessage":{"content":"Hola"}}]"""
            )
        )
        server.enqueue(
            success(
                """[{"_id":"m1","conversationId":"c1","content":"Hola","senderType":"agent","senderName":"Ana","createdAt":1700000000000}]"""
            )
        )

        val conversations = api.getConversations("v1", "wst_abc")
        val messages = api.getMessages("c1", "v1", "wst_abc")

        assertEquals("conversations:listByVisitor", lastArgs().first)
        assertEquals("messages:list", lastArgs().first)
        assertEquals(Conversation("c1", "open", "Hola", 1_700_000_000_000L, 2), conversations.single())
        assertEquals("Ana", messages.single().senderName)
        assertEquals("agent", messages.single().senderType)
    }

    @Test
    fun `sending a message uses the visitor as sender`() = runTest {
        server.enqueue(success("\"m2\""))

        val id = api.sendMessage("c1", "v1", "wst_abc", "Hello")

        val (path, args) = lastArgs()
        assertEquals("messages:send", path)
        assertEquals("visitor", args.getString("senderType"))
        assertEquals("v1", args.getString("senderId"))
        assertEquals("m2", id)
    }

    @Test
    fun `articles are requested in the messenger language`() = runTest {
        server.enqueue(success("""[{"_id":"a1","title":"Bienvenue","content":"# Titre","slug":"bienvenue"}]"""))

        val articles = api.getArticles("v1", "wst_abc", "fr")

        val (path, args) = lastArgs()
        assertEquals("articles:listForVisitor", path)
        assertEquals("fr", args.getString("language"))
        assertEquals("bienvenue", articles.single().slug)
    }

    @Test
    fun `tickets use the visitor session`() = runTest {
        server.enqueue(success("\"t1\""))
        server.enqueue(
            success("""[{"_id":"t1","subject":"Bug","status":"submitted","createdAt":1,"updatedAt":2}]""")
        )
        server.enqueue(success("""[{"_id":"tc1","ticketId":"t1","authorType":"agent","content":"On it","createdAt":3}]"""))

        assertEquals("t1", api.createTicket("v1", "wst_abc", "Bug", null, "high"))
        val (createPath, createArgs) = lastArgs()
        assertEquals("tickets:create", createPath)
        assertEquals("high", createArgs.getString("priority"))

        assertEquals("submitted", api.listTickets("v1", "wst_abc").single().status)
        assertEquals("tickets:listByVisitor", lastArgs().first)

        assertEquals("On it", api.getTicketComments("t1", "v1", "wst_abc").single().content)
        val (commentsPath, commentsArgs) = lastArgs()
        assertEquals("tickets:getComments", commentsPath)
        assertFalse(commentsArgs.getBoolean("includeInternal"))
    }

    @Test
    fun `carousels come from the eligible list with their buttons`() = runTest {
        server.enqueue(
            success(
                """[{"_id":"car1","name":"Onboarding","screens":[{"id":"s1","title":"Hi","buttons":[{"text":"Go","action":"next"}]}]}]"""
            )
        )

        val carousel = api.listActiveCarousels("v1", "wst_abc").single()

        assertEquals("carousels:listActive", lastArgs().first)
        assertEquals("Go", carousel.screens.single().buttons.single().text)
    }

    @Test
    fun `event properties keep only values the backend accepts`() {
        val normalized = AnswelAPIClient.normalizeEventProperties(
            mapOf("a" to "x", "b" to 1, "c" to listOf("y", 2), "d" to mapOf("no" to 1), "e" to null)
        )
        assertEquals(setOf("a", "b", "c", "e"), normalized?.keys)
        assertNull(AnswelAPIClient.normalizeEventProperties(mapOf("d" to Any())))
    }
}

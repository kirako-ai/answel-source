package com.answel.sdk.core

import com.answel.sdk.AnswelError
import com.answel.sdk.AnswelUser
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Test

/**
 * The visitor flow of the SDK against a real answel backend. Skipped unless
 * ANSWEL_TEST_CONVEX_URL and ANSWEL_TEST_WORKSPACE_ID are set (a test deployment and a
 * test workspace, never production):
 *
 * ANSWEL_TEST_CONVEX_URL=https://... ANSWEL_TEST_WORKSPACE_ID=... ./gradlew :sdk:testDebugUnitTest --tests '*LiveBackendTest*'
 */
class LiveBackendTest {

    private val convexUrl = System.getenv("ANSWEL_TEST_CONVEX_URL")
    private val workspaceId = System.getenv("ANSWEL_TEST_WORKSPACE_ID")
    private val device = DeviceInfo(os = "Android 15", deviceType = "mobile", appIdentifier = "com.answel.sdk.test")

    @Test
    fun `visitor flow works against the backend`() = runBlocking {
        assumeTrue(!convexUrl.isNullOrBlank() && !workspaceId.isNullOrBlank())
        val api = AnswelAPIClient(workspaceId!!, ConvexHttpClient(convexUrl!!))
        val sessionId = SessionManager.newSessionId()

        // Session, resumed from the same session ID
        val boot = api.bootSession(sessionId, device)
        val resumed = api.bootSession(sessionId, device, existingVisitorId = boot.visitorId)
        assertEquals(boot.visitorId, resumed.visitorId)
        val token = resumed.sessionToken
        val visitorId = resumed.visitorId

        api.setLanguage(visitorId, token, "fr")
        api.heartbeat(visitorId, token)
        api.trackEvent(visitorId, token, "sdk_live_test", mapOf("platform" to "android", "n" to 1), sessionId)

        // Identification without identity verification stays on this visitor
        val identified = api.identifyVisitor(visitorId, token, AnswelUser(userId = "android-live-test", name = "Live Test"), device)
        assertEquals(visitorId, identified)

        // Conversation
        val conversationId = api.createConversation(visitorId, token)
        api.sendMessage(conversationId, visitorId, token, "Hello from the Android SDK")
        val messages = api.getMessages(conversationId, visitorId, token)
        assertTrue(messages.any { it.senderType == "visitor" && it.content == "Hello from the Android SDK" })
        api.markAsRead(conversationId, visitorId, token)
        assertTrue(api.getConversations(visitorId, token).any { it.id == conversationId })
        api.isAiAgentEnabled()

        // Help center, tickets, carousels, push token
        val articles = api.getArticles(visitorId, token, "en")
        println("Articles visible to the visitor: ${articles.map { it.title }}")
        api.searchArticles(visitorId, token, "android", "en")
        val ticketId = api.createTicket(visitorId, token, "Android SDK live test", "Created by LiveBackendTest", "low")
        assertTrue(api.listTickets(visitorId, token).any { it.id == ticketId })
        assertEquals("Android SDK live test", api.getTicket(ticketId, visitorId, token)?.subject)
        api.addTicketComment(ticketId, visitorId, token, "A visitor comment")
        assertTrue(api.getTicketComments(ticketId, visitorId, token).any { it.content == "A visitor comment" })
        api.listActiveCarousels(visitorId, token)
        api.registerPushToken(visitorId, token, "fcm-live-test-$sessionId")
        api.unregisterPushToken(visitorId, token, "fcm-live-test-$sessionId")

        // Refresh, then revoke: the revoked token is refused
        delay(1_000)
        val refreshed = api.refreshSession(token)
        assertNotEquals(token, refreshed.sessionToken)
        api.revokeSession(refreshed.sessionToken)
        val refused = try {
            api.getConversations(visitorId, refreshed.sessionToken)
            null
        } catch (e: AnswelError.ServerError) {
            e
        }
        assertNotNull("A revoked session token must be refused", refused)
    }
}

package com.answel.sdk.push

import org.junit.Assert.*
import org.junit.Test

class PushNotificationManagerTest {

    @Test
    fun `new message notification opens its conversation`() {
        val deepLink = PushNotificationManager.parseNotification(
            mapOf("type" to "new_message", "conversationId" to "c1")
        )
        assertEquals("c1", deepLink?.conversationId)
    }

    @Test
    fun `ticket notification is recognised`() {
        val deepLink = PushNotificationManager.parseNotification(
            mapOf("type" to "ticket_comment", "ticketId" to "t1", "commentId" to "x")
        )
        assertEquals("t1", deepLink?.ticketId)
    }

    @Test
    fun `other notifications are left to the app`() {
        assertNull(PushNotificationManager.parseNotification(mapOf("type" to "promo")))
        assertNull(PushNotificationManager.parseNotification(mapOf("conversationId" to "c1")))
        assertNull(PushNotificationManager.parseNotification(emptyMap()))
    }
}

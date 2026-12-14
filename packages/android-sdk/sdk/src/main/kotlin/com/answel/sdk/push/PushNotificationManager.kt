package com.answel.sdk.push

import com.answel.sdk.core.AnswelAPIClient
import com.answel.sdk.core.Logger
import com.answel.sdk.core.SessionManager

/**
 * Registers the device's FCM token for the current visitor (`visitorPushTokens:register`,
 * provider "fcm") and recognises answel notifications.
 *
 * The backend sends native FCM tokens directly through FCM HTTP v1 with the workspace's
 * Firebase service account (#311).
 */
internal class PushNotificationManager(
    private val apiClient: AnswelAPIClient,
    private val sessionManager: SessionManager
) {
    private var registeredFor: Pair<String, String>? = null

    /** Saves the token and registers it for the current visitor. */
    suspend fun registerToken(token: String) {
        sessionManager.pushToken = token
        val visitorId = sessionManager.visitorId ?: return
        val sessionToken = sessionManager.sessionToken ?: return
        if (registeredFor == (visitorId to token)) {
            Logger.d("Push token already registered")
            return
        }
        apiClient.registerPushToken(visitorId, sessionToken, token)
        registeredFor = visitorId to token
        Logger.i("Push token registered with backend")
    }

    /** Registers the saved token again, for a new visitor after boot or logout. */
    suspend fun registerSavedToken() {
        val token = sessionManager.pushToken ?: return
        try {
            registerToken(token)
        } catch (e: Exception) {
            Logger.w("Push token registration failed", e)
        }
    }

    /** Detaches the token from the visitor leaving the device (logout). */
    suspend fun unregisterCurrentToken() {
        val token = sessionManager.pushToken ?: return
        val visitorId = sessionManager.visitorId ?: return
        val sessionToken = sessionManager.sessionToken ?: return
        try {
            apiClient.unregisterPushToken(visitorId, sessionToken, token)
        } catch (e: Exception) {
            Logger.w("Push token unregistration failed", e)
        }
        registeredFor = null
    }

    fun handleNotification(data: Map<String, String>): Boolean {
        val deepLink = parseNotification(data) ?: return false
        Logger.d("Handling answel notification: type=${deepLink.type}")
        pendingDeepLink = deepLink
        return true
    }

    fun consumePendingDeepLink(): DeepLink? {
        val deepLink = pendingDeepLink
        pendingDeepLink = null
        return deepLink
    }

    data class DeepLink(
        val type: String,
        val conversationId: String?,
        val ticketId: String?
    )

    companion object {
        @Volatile private var pendingDeepLink: DeepLink? = null

        /** Visitor notification types sent by the backend (push.ts, notifications/emitters). */
        private val CONVERSATION_TYPES = setOf("new_message")
        private val TICKET_TYPE_PREFIX = "ticket_"

        internal fun parseNotification(data: Map<String, String>): DeepLink? {
            val type = data["type"] ?: return null
            val conversationId = data["conversationId"]
            val ticketId = data["ticketId"]
            return when {
                type in CONVERSATION_TYPES && conversationId != null ->
                    DeepLink(type, conversationId, null)
                type.startsWith(TICKET_TYPE_PREFIX) && ticketId != null ->
                    DeepLink(type, null, ticketId)
                else -> null
            }
        }
    }
}

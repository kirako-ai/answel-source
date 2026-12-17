package com.answel.sdk

import android.content.Context
import android.content.Intent
import com.answel.sdk.core.AnswelAPIClient
import com.answel.sdk.core.ConvexHttpClient
import com.answel.sdk.core.Logger
import com.answel.sdk.core.MessengerSettings
import com.answel.sdk.core.SessionManager
import com.answel.sdk.core.Ticket
import com.answel.sdk.core.TicketComment
import com.answel.sdk.push.PushNotificationManager
import com.answel.sdk.ui.views.AnswelActivity
import kotlinx.coroutines.*

/**
 * Main entry point for the answel Android SDK.
 * Use this object to initialize the SDK, identify users, track events, and present UI.
 */
object Answel {

    @Volatile private var isInitialized = false
    @Volatile private var messengerSettings: MessengerSettings? = null
    private var config: AnswelConfig? = null
    private var apiClient: AnswelAPIClient? = null
    private var sessionManager: SessionManager? = null
    private var pushManager: PushNotificationManager? = null
    private var applicationContext: Context? = null
    private var heartbeatJob: Job? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    private const val HEARTBEAT_INTERVAL_MS = 30_000L

    /**
     * Initialize the SDK with workspace credentials.
     * Call this once when your app starts, typically in your Application class.
     *
     * @param context Application context
     * @param config SDK configuration including workspace ID and backend URL
     * @throws IllegalArgumentException if the backend URL is not https (http is accepted for local development)
     * @throws AnswelError.ServerError if the backend refuses the session (unknown workspace,
     * workspace read-only, app origin not allowed)
     */
    suspend fun initialize(context: Context, config: AnswelConfig) {
        if (isInitialized) {
            Logger.w("SDK already initialized")
            return
        }

        Logger.isDebugEnabled = config.debug
        val convex = ConvexHttpClient(config.convexUrl)
        val apiClient = AnswelAPIClient(config.workspaceId, convex)
        val sessionManager = SessionManager(
            context.applicationContext,
            apiClient,
            config.workspaceId,
            config.language
        )
        val pushManager = PushNotificationManager(apiClient, sessionManager)

        sessionManager.initializeSession()
        // Best effort: without the workspace settings, the screens keep the default look.
        val settings = try {
            apiClient.getMessengerSettings()
        } catch (e: Exception) {
            Logger.w("Messenger settings failed", e)
            null
        }

        this.messengerSettings = settings
        this.applicationContext = context.applicationContext
        this.config = config
        this.apiClient = apiClient
        this.sessionManager = sessionManager
        this.pushManager = pushManager
        isInitialized = true

        startHeartbeat()
        pushManager.registerSavedToken()
        Logger.i("SDK initialized")
    }

    /**
     * Identify the current user with their attributes.
     * Call this when a user logs in or when you have user information.
     *
     * Pass [AnswelUser.userHash] (HMAC computed on your server) so that answel can verify the
     * identity: only a verified user finds their previous conversations on another device.
     *
     * @throws AnswelError.NotInitialized if SDK is not initialized
     */
    suspend fun identify(user: AnswelUser) {
        ensureInitialized()
        val session = requireSession()
        val previousVisitorId = session.visitorId
        session.identify(user)
        if (session.visitorId != previousVisitorId) {
            pushManager?.registerSavedToken()
        }
        Logger.i("User identified")
    }

    /**
     * Get the current session token (for advanced use cases).
     */
    val sessionToken: String?
        get() = sessionManager?.sessionToken

    /**
     * Track a custom event for analytics and targeting.
     *
     * @param name Event name (e.g., "purchase_completed")
     * @param properties Optional event properties: strings, numbers, booleans, null, or lists of
     * strings or numbers. Other values are left out.
     * @throws AnswelError.NotInitialized if SDK is not initialized
     */
    suspend fun trackEvent(name: String, properties: Map<String, Any?>? = null) {
        ensureInitialized()
        val session = requireSession()
        val visitorId = session.visitorId ?: throw AnswelError.NoVisitor
        val token = session.sessionToken ?: throw AnswelError.NoVisitor
        val sessionId = session.sessionId ?: throw AnswelError.NoVisitor

        requireApi().trackEvent(visitorId, token, name, properties, sessionId)
        Logger.i("Event tracked: $name")
    }

    /**
     * Log out the current user and reset the session.
     * A new anonymous visitor will be created.
     *
     * @throws AnswelError.NotInitialized if SDK is not initialized
     */
    suspend fun logout() {
        ensureInitialized()
        stopHeartbeat()
        pushManager?.unregisterCurrentToken()
        requireSession().logout()
        pushManager?.registerSavedToken()
        startHeartbeat()
        Logger.i("User logged out")
    }

    /**
     * Present the messenger UI.
     * Shows the conversation list or active conversation.
     *
     * @param context Activity context to launch from
     */
    fun present(context: Context) {
        presentMessenger(context)
    }

    /**
     * Present the messenger UI (alias for present()).
     *
     * @param context Activity context to launch from
     */
    fun presentMessenger(context: Context) {
        launchScreen(context, AnswelActivity.SCREEN_MESSENGER)
    }

    /**
     * Present one conversation of the messenger, for example from a notification.
     */
    fun presentConversation(context: Context, conversationId: String) {
        launchScreen(context, AnswelActivity.SCREEN_MESSENGER) {
            putExtra(AnswelActivity.EXTRA_CONVERSATION_ID, conversationId)
        }
    }

    /**
     * Present the help center UI.
     *
     * @param context Activity context to launch from
     */
    fun presentHelpCenter(context: Context) {
        launchScreen(context, AnswelActivity.SCREEN_HELP_CENTER)
    }

    /**
     * Present a carousel by ID. It shows only if the visitor is eligible for it (active and
     * matching its audience).
     *
     * @param context Activity context to launch from
     * @param carouselId The carousel ID to display
     */
    fun presentCarousel(context: Context, carouselId: String) {
        launchScreen(context, AnswelActivity.SCREEN_CAROUSEL) {
            putExtra(AnswelActivity.EXTRA_CAROUSEL_ID, carouselId)
        }
    }

    /**
     * Handle a received push notification.
     * Call this from your FirebaseMessagingService.
     *
     * @param data The notification data payload
     * @return true if the notification was handled by answel, false otherwise
     */
    fun handlePushNotification(data: Map<String, String>): Boolean {
        val manager = pushManager
        return if (manager != null) {
            manager.handleNotification(data)
        } else {
            PushNotificationManager.parseNotification(data) != null
        }
    }

    /**
     * Open the conversation of the last answel notification received, if any.
     * Call it when your app opens from a notification.
     *
     * @return true if a conversation was opened
     */
    fun openPendingNotification(context: Context): Boolean {
        val deepLink = pushManager?.consumePendingDeepLink() ?: return false
        val conversationId = deepLink.conversationId ?: return false
        presentConversation(context, conversationId)
        return true
    }

    /**
     * Register an FCM token with the backend.
     * Call this when you receive a new token in onNewToken. A token received before
     * initialization is kept and registered when the SDK starts.
     *
     * @param token The FCM device token
     */
    suspend fun registerPushToken(token: String) {
        val manager = pushManager
        if (manager == null) {
            pendingPushToken = token
            return
        }
        manager.registerToken(token)
    }

    @Volatile private var pendingPushToken: String? = null

    // Tickets (same calls as sdk-core's tickets API)

    /** Create a ticket for the current visitor. [priority] is `low`, `normal`, `high` or `urgent`. */
    suspend fun createTicket(subject: String, description: String? = null, priority: String? = null): String {
        val (visitorId, token) = requireVisitor()
        return requireApi().createTicket(visitorId, token, subject, description, priority)
    }

    /** The current visitor's tickets. */
    suspend fun listTickets(): List<Ticket> {
        val (visitorId, token) = requireVisitor()
        return requireApi().listTickets(visitorId, token)
    }

    suspend fun getTicket(ticketId: String): Ticket? {
        val (visitorId, token) = requireVisitor()
        return requireApi().getTicket(ticketId, visitorId, token)
    }

    /** Public comments of a ticket; team comments come translated when translation is on (#69). */
    suspend fun getTicketComments(ticketId: String): List<TicketComment> {
        val (visitorId, token) = requireVisitor()
        return requireApi().getTicketComments(ticketId, visitorId, token)
    }

    suspend fun addTicketComment(ticketId: String, content: String): String? {
        val (visitorId, token) = requireVisitor()
        return requireApi().addTicketComment(ticketId, visitorId, token, content)
    }

    /**
     * Check if the SDK is initialized.
     */
    val isReady: Boolean
        get() = isInitialized

    /**
     * Get the current visitor ID.
     */
    val visitorId: String?
        get() = sessionManager?.visitorId

    /**
     * Get the current theme.
     */
    val theme: AnswelTheme
        get() = config?.theme ?: AnswelTheme()

    /** Language of the messenger and help center ("en", "fr", "es" or "de"). */
    val language: String
        get() = sessionManager?.language ?: "en"

    // Internal accessors for UI components
    internal val apiClientInternal: AnswelAPIClient?
        get() = apiClient

    internal val sessionManagerInternal: SessionManager?
        get() = sessionManager

    internal val configInternal: AnswelConfig?
        get() = config

    internal val messengerSettingsInternal: MessengerSettings?
        get() = messengerSettings

    internal val contextInternal: Context?
        get() = applicationContext

    /** Work that must outlive a screen, such as waiting for the AI reply. */
    internal val backgroundScope: CoroutineScope
        get() = scope

    private fun ensureInitialized() {
        if (!isInitialized) {
            throw AnswelError.NotInitialized
        }
    }

    private fun requireSession(): SessionManager = sessionManager ?: throw AnswelError.NotInitialized

    private fun requireApi(): AnswelAPIClient = apiClient ?: throw AnswelError.NotInitialized

    internal fun requireVisitor(): Pair<String, String> {
        ensureInitialized()
        val session = requireSession()
        val visitorId = session.visitorId ?: throw AnswelError.NoVisitor
        val token = session.sessionToken ?: throw AnswelError.NoVisitor
        return visitorId to token
    }

    private fun launchScreen(context: Context, screen: String, extras: Intent.() -> Unit = {}) {
        if (!isInitialized) {
            Logger.e("SDK not initialized. Call initialize() first.")
            return
        }
        val intent = Intent(context, AnswelActivity::class.java).apply {
            putExtra(AnswelActivity.EXTRA_SCREEN, screen)
            extras()
            if (context !is android.app.Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
    }

    private fun startHeartbeat() {
        stopHeartbeat()
        heartbeatJob = scope.launch {
            pendingPushToken?.let { token ->
                pendingPushToken = null
                try {
                    pushManager?.registerToken(token)
                } catch (e: Exception) {
                    Logger.w("Push token registration failed", e)
                }
            }
            while (isActive) {
                sendHeartbeat()
                delay(HEARTBEAT_INTERVAL_MS)
            }
        }
    }

    private fun stopHeartbeat() {
        heartbeatJob?.cancel()
        heartbeatJob = null
    }

    private suspend fun sendHeartbeat() {
        val session = sessionManager ?: return
        val visitorId = session.visitorId ?: return
        val token = session.sessionToken ?: return
        try {
            apiClient?.heartbeat(visitorId, token)
        } catch (e: Exception) {
            Logger.w("Heartbeat failed", e)
        }
    }

    /**
     * Reset the SDK state. For testing purposes only.
     */
    fun reset() {
        stopHeartbeat()
        sessionManager?.reset()
        apiClient = null
        sessionManager = null
        pushManager = null
        config = null
        messengerSettings = null
        applicationContext = null
        pendingPushToken = null
        isInitialized = false
    }
}

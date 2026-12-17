package com.answel.sdk.core

import com.answel.sdk.AnswelError
import com.answel.sdk.AnswelUser
import org.json.JSONArray
import org.json.JSONObject

/**
 * The visitor-side backend calls of the SDK. Same functions and arguments as
 * `@answel/sdk-core` (packages/sdk-core/src/api), which the React Native SDK uses.
 */
internal class AnswelAPIClient(
    private val workspaceId: String,
    private val convex: ConvexHttpClient
) {

    // Sessions (widgetSessions.ts)

    suspend fun bootSession(
        sessionId: String,
        device: DeviceInfo,
        existingVisitorId: String? = null,
        user: AnswelUser? = null
    ): BootSessionResponse {
        val args = convexArgs(
            "workspaceId" to workspaceId,
            "sessionId" to sessionId,
            "device" to device.toMap(),
            "clientPlatform" to PLATFORM,
            "clientType" to CLIENT_TYPE,
            "clientVersion" to SDK_VERSION,
            "clientIdentifier" to device.appIdentifier,
            "existingVisitorId" to existingVisitorId,
            "email" to user?.email,
            "name" to user?.name,
            "externalUserId" to user?.userId,
            "userHash" to user?.userHash
        )
        val result = convex.mutation("widgetSessions:boot", args) as? JSONObject
            ?: throw AnswelError.ParseError(null)
        return BootSessionResponse(
            visitorId = result.getJSONObject("visitor").getString("_id"),
            sessionToken = result.getString("sessionToken"),
            expiresAt = result.getDouble("expiresAt").toLong()
        )
    }

    suspend fun refreshSession(sessionToken: String): RefreshSessionResponse {
        val result = convex.mutation(
            "widgetSessions:refresh",
            convexArgs("sessionToken" to sessionToken)
        ) as? JSONObject ?: throw AnswelError.ParseError(null)
        return RefreshSessionResponse(
            sessionToken = result.getString("sessionToken"),
            expiresAt = result.getDouble("expiresAt").toLong()
        )
    }

    suspend fun revokeSession(sessionToken: String) {
        convex.mutation("widgetSessions:revoke", convexArgs("sessionToken" to sessionToken))
    }

    // Visitors (visitors/mutations.ts)

    /** Returns the visitor ID after identification: it changes when a verified identity merges this visitor into its contact. */
    suspend fun identifyVisitor(
        visitorId: String,
        sessionToken: String,
        user: AnswelUser,
        device: DeviceInfo
    ): String? {
        val attributes = LinkedHashMap<String, Any?>()
        user.company?.let { attributes["company"] = it }
        attributes.putAll(user.customAttributes)
        val result = convex.mutation(
            "visitors:identify",
            convexArgs(
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "email" to user.email,
                "name" to user.name,
                "externalUserId" to user.userId,
                "userHash" to user.userHash,
                "device" to device.toMap(),
                "clientPlatform" to PLATFORM,
                "customAttributes" to normalizeCustomAttributes(attributes)
            )
        ) as? JSONObject
        return result?.optStringOrNull("_id")
    }

    suspend fun heartbeat(visitorId: String, sessionToken: String) {
        convex.mutation(
            "visitors:heartbeat",
            convexArgs(
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "clientPlatform" to PLATFORM
            )
        )
    }

    /** Language the messenger speaks to the visitor (#22), used for automatic translation (#69). */
    suspend fun setLanguage(visitorId: String, sessionToken: String, language: String) {
        convex.mutation(
            "visitors:setLanguage",
            convexArgs(
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "language" to language
            )
        )
    }

    // Events (events.ts)

    suspend fun trackEvent(
        visitorId: String,
        sessionToken: String,
        name: String,
        properties: Map<String, Any?>?,
        sessionId: String
    ) {
        convex.mutation(
            "events:track",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "name" to name,
                "properties" to normalizeEventProperties(properties),
                "sessionId" to sessionId
            )
        )
    }

    // Push tokens (visitorPushTokens.ts)

    suspend fun registerPushToken(visitorId: String, sessionToken: String, token: String) {
        convex.mutation(
            "visitorPushTokens:register",
            convexArgs(
                "visitorId" to visitorId,
                "token" to token,
                "platform" to PLATFORM,
                "provider" to "fcm",
                "sessionToken" to sessionToken,
                "workspaceId" to workspaceId
            )
        )
    }

    suspend fun unregisterPushToken(visitorId: String, sessionToken: String, token: String) {
        convex.mutation(
            "visitorPushTokens:unregister",
            convexArgs(
                "token" to token,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "workspaceId" to workspaceId
            )
        )
    }

    // Conversations and messages (conversations.ts, messages.ts)

    suspend fun getConversations(visitorId: String, sessionToken: String): List<Conversation> {
        val result = convex.query(
            "conversations:listByVisitor",
            convexArgs(
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "workspaceId" to workspaceId
            )
        ) as? JSONArray
        return result.objects().map(::parseConversation)
    }

    suspend fun createConversation(visitorId: String, sessionToken: String): String {
        val result = convex.mutation(
            "conversations:createForVisitor",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        ) as? JSONObject ?: throw AnswelError.ParseError(null)
        return result.getString("_id")
    }

    suspend fun getMessages(conversationId: String, visitorId: String, sessionToken: String): List<Message> {
        val result = convex.query(
            "messages:list",
            convexArgs(
                "conversationId" to conversationId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        ) as? JSONArray
        return result.objects().map(::parseMessage)
    }

    suspend fun sendMessage(
        conversationId: String,
        visitorId: String,
        sessionToken: String,
        content: String
    ): String? {
        val result = convex.mutation(
            "messages:send",
            convexArgs(
                "conversationId" to conversationId,
                "senderId" to visitorId,
                "senderType" to "visitor",
                "content" to content,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        )
        return result as? String
    }

    suspend fun markAsRead(conversationId: String, visitorId: String, sessionToken: String) {
        convex.mutation(
            "conversations:markAsRead",
            convexArgs(
                "id" to conversationId,
                "readerType" to "visitor",
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        )
    }

    /** Color, light or dark mode and logo set for the messenger in the workspace settings. */
    suspend fun getMessengerSettings(): MessengerSettings {
        val result = convex.query(
            "messengerSettings:getPublicSettings",
            convexArgs("workspaceId" to workspaceId)
        ) as? JSONObject
        return MessengerSettings(
            primaryColor = result?.optStringOrNull("primaryColor"),
            themeMode = result?.optStringOrNull("themeMode"),
            logo = result?.optStringOrNull("logo")
        )
    }

    // AI agent (aiAgent.ts, aiAgentActions.ts): like the web widget, the client asks for the
    // AI reply after sending a message; the reply arrives as a message of the conversation.

    suspend fun isAiAgentEnabled(): Boolean {
        val result = convex.query(
            "aiAgent:getPublicSettings",
            convexArgs("workspaceId" to workspaceId)
        ) as? JSONObject
        return result?.optBoolean("enabled", false) ?: false
    }

    suspend fun generateAiResponse(
        conversationId: String,
        visitorId: String,
        sessionToken: String,
        query: String,
        history: List<Message>
    ) {
        val conversationHistory = history.map {
            mapOf(
                "role" to if (it.senderType == "visitor") "user" else "assistant",
                "content" to it.content
            )
        }
        convex.action(
            "aiAgentActions:generateResponse",
            convexArgs(
                "workspaceId" to workspaceId,
                "conversationId" to conversationId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "query" to query,
                "conversationHistory" to conversationHistory
            )
        )
    }

    suspend fun handoffToHuman(conversationId: String, visitorId: String, sessionToken: String, reason: String) {
        convex.mutation(
            "aiAgent:handoffToHuman",
            convexArgs(
                "conversationId" to conversationId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "reason" to reason
            )
        )
    }

    // Help center (articles.ts)

    suspend fun getArticles(visitorId: String?, sessionToken: String?, language: String?): List<Article> {
        val result = convex.query(
            "articles:listForVisitor",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "language" to language
            )
        ) as? JSONArray
        return result.objects().map(::parseArticle)
    }

    suspend fun searchArticles(
        visitorId: String?,
        sessionToken: String?,
        query: String,
        language: String?
    ): List<Article> {
        val result = convex.query(
            "articles:searchForVisitor",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "query" to query,
                "language" to language
            )
        ) as? JSONArray
        return result.objects().map(::parseArticle)
    }

    // Tickets (tickets.ts)

    suspend fun createTicket(
        visitorId: String,
        sessionToken: String,
        subject: String,
        description: String?,
        priority: String?
    ): String {
        return convex.mutation(
            "tickets:create",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "subject" to subject,
                "description" to description,
                "priority" to priority
            )
        ) as? String ?: throw AnswelError.ParseError(null)
    }

    suspend fun listTickets(visitorId: String, sessionToken: String): List<Ticket> {
        val result = convex.query(
            "tickets:listByVisitor",
            convexArgs(
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "workspaceId" to workspaceId
            )
        ) as? JSONArray
        return result.objects().map(::parseTicket)
    }

    suspend fun getTicket(ticketId: String, visitorId: String, sessionToken: String): Ticket? {
        val result = convex.query(
            "tickets:get",
            convexArgs("id" to ticketId, "visitorId" to visitorId, "sessionToken" to sessionToken)
        ) as? JSONObject
        return result?.let(::parseTicket)
    }

    suspend fun getTicketComments(ticketId: String, visitorId: String, sessionToken: String): List<TicketComment> {
        val result = convex.query(
            "tickets:getComments",
            convexArgs(
                "ticketId" to ticketId,
                "includeInternal" to false,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        ) as? JSONArray
        return result.objects().map(::parseTicketComment)
    }

    suspend fun addTicketComment(ticketId: String, visitorId: String, sessionToken: String, content: String): String? {
        return convex.mutation(
            "tickets:addComment",
            convexArgs(
                "ticketId" to ticketId,
                "content" to content,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        ) as? String
    }

    // Carousels (carousels/delivery.ts). A visitor reads the carousels it is eligible for;
    // `carousels:get` is reserved to the team.

    suspend fun listActiveCarousels(visitorId: String, sessionToken: String): List<Carousel> {
        val result = convex.query(
            "carousels:listActive",
            convexArgs(
                "workspaceId" to workspaceId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken
            )
        ) as? JSONArray
        return result.objects().map(::parseCarousel)
    }

    suspend fun recordCarouselImpression(
        carouselId: String,
        visitorId: String,
        sessionToken: String,
        action: String,
        screenIndex: Int?
    ) {
        convex.mutation(
            "carousels:recordImpression",
            convexArgs(
                "carouselId" to carouselId,
                "visitorId" to visitorId,
                "sessionToken" to sessionToken,
                "action" to action,
                "screenIndex" to screenIndex
            )
        )
    }

    data class BootSessionResponse(
        val visitorId: String,
        val sessionToken: String,
        val expiresAt: Long
    )

    data class RefreshSessionResponse(
        val sessionToken: String,
        val expiresAt: Long
    )

    companion object {
        const val PLATFORM = "android"
        const val CLIENT_TYPE = "mobile_sdk"
        const val SDK_VERSION = com.answel.sdk.BuildConfig.SDK_VERSION

        internal fun parseConversation(json: JSONObject): Conversation {
            val lastMessage = json.optJSONObject("lastMessage")
            return Conversation(
                id = json.getString("_id"),
                status = json.optStringOrNull("status"),
                lastMessage = lastMessage?.optStringOrNull("content"),
                lastMessageAt = json.optLongOrNull("lastMessageAt")
                    ?: json.optLongOrNull("createdAt")
                    ?: json.optLongOrNull("_creationTime")
                    ?: 0L,
                unreadCount = json.optInt("unreadByVisitor", 0)
            )
        }

        internal fun parseMessage(json: JSONObject): Message = Message(
            id = json.getString("_id"),
            conversationId = json.optString("conversationId"),
            content = json.optString("content"),
            senderType = json.optString("senderType"),
            senderName = json.optStringOrNull("senderName"),
            createdAt = json.optLongOrNull("createdAt") ?: json.optLongOrNull("_creationTime") ?: 0L
        )

        internal fun parseArticle(json: JSONObject): Article = Article(
            id = json.getString("_id"),
            title = json.optString("title"),
            content = json.optStringOrNull("content"),
            slug = json.optStringOrNull("slug"),
            collectionId = json.optStringOrNull("collectionId")
        )

        internal fun parseTicket(json: JSONObject): Ticket = Ticket(
            id = json.getString("_id"),
            subject = json.optString("subject"),
            description = json.optStringOrNull("description"),
            status = json.optString("status"),
            priority = json.optStringOrNull("priority"),
            createdAt = json.optLongOrNull("createdAt") ?: 0L,
            updatedAt = json.optLongOrNull("updatedAt") ?: 0L,
            resolvedAt = json.optLongOrNull("resolvedAt")
        )

        internal fun parseTicketComment(json: JSONObject): TicketComment = TicketComment(
            id = json.getString("_id"),
            ticketId = json.optString("ticketId"),
            authorType = json.optString("authorType"),
            content = json.optString("content"),
            createdAt = json.optLongOrNull("createdAt") ?: 0L
        )

        internal fun parseCarousel(json: JSONObject): Carousel = Carousel(
            id = json.getString("_id"),
            name = json.optStringOrNull("name"),
            screens = json.optJSONArray("screens").objects().map { screen ->
                CarouselScreen(
                    id = screen.optString("id"),
                    title = screen.optStringOrNull("title"),
                    body = screen.optStringOrNull("body"),
                    imageUrl = screen.optStringOrNull("imageUrl"),
                    buttons = screen.optJSONArray("buttons").objects().map { button ->
                        CarouselButton(
                            text = button.optString("text"),
                            action = button.optString("action"),
                            url = button.optStringOrNull("url"),
                            deepLink = button.optStringOrNull("deepLink")
                        )
                    }
                )
            }
        )

        /** Same rule as sdk-core: strings, numbers, booleans, null, and lists of strings or numbers. */
        internal fun normalizeEventProperties(properties: Map<String, Any?>?): Map<String, Any?>? {
            if (properties == null) return null
            val normalized = LinkedHashMap<String, Any?>()
            for ((key, value) in properties) {
                when {
                    value == null || value is String || value is Number || value is Boolean ->
                        normalized[key] = value
                    value is Iterable<*> && value.all { it is String || it is Number } ->
                        normalized[key] = value.toList()
                }
            }
            return normalized.ifEmpty { null }
        }

        /** JSON values only; a key set to null removes it from the contact (#285). */
        internal fun normalizeCustomAttributes(attributes: Map<String, Any?>): Map<String, Any?>? {
            val normalized = LinkedHashMap<String, Any?>()
            for ((key, value) in attributes) {
                normalized[key] = when (value) {
                    null, is String, is Number, is Boolean, is Map<*, *>, is Iterable<*> -> value
                    else -> value.toString()
                }
            }
            return normalized.ifEmpty { null }
        }
    }
}

/** Messenger settings of the workspace used by the SDK screens. */
internal data class MessengerSettings(
    /** "#rrggbb". */
    val primaryColor: String?,
    /** "light", "dark" or "system". */
    val themeMode: String?,
    val logo: String?
)

/** Device details sent with the session, as the React Native SDK does. */
internal data class DeviceInfo(
    val os: String,
    val deviceType: String,
    val appIdentifier: String?
) {
    fun toMap(): Map<String, Any?> = mapOf(
        "os" to os,
        "deviceType" to deviceType,
        "platform" to AnswelAPIClient.PLATFORM
    )
}

data class Conversation(
    val id: String,
    val status: String?,
    val lastMessage: String?,
    val lastMessageAt: Long,
    val unreadCount: Int
)

/**
 * A message as the visitor sees it: a team reply comes in the visitor's language when
 * the backend translated it (#69). [senderType] is `visitor`, `agent`, `user` or `bot`.
 */
data class Message(
    val id: String,
    val conversationId: String,
    val content: String,
    val senderType: String,
    val senderName: String?,
    val createdAt: Long
)

data class Article(
    val id: String,
    val title: String,
    val content: String?,
    val slug: String?,
    val collectionId: String?
)

/** [status] is `submitted`, `in_progress`, `waiting_on_customer` or `resolved`. */
data class Ticket(
    val id: String,
    val subject: String,
    val description: String?,
    val status: String,
    val priority: String?,
    val createdAt: Long,
    val updatedAt: Long,
    val resolvedAt: Long?
)

data class TicketComment(
    val id: String,
    val ticketId: String,
    val authorType: String,
    val content: String,
    val createdAt: Long
)

data class Carousel(
    val id: String,
    val name: String?,
    val screens: List<CarouselScreen>
)

data class CarouselScreen(
    val id: String,
    val title: String?,
    val body: String?,
    val imageUrl: String?,
    val buttons: List<CarouselButton> = emptyList()
)

/** [action] is `url`, `dismiss`, `next` or `deeplink`. */
data class CarouselButton(
    val text: String,
    val action: String,
    val url: String?,
    val deepLink: String?
)

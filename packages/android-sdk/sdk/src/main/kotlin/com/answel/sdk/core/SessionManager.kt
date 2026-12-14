package com.answel.sdk.core

import android.content.Context
import android.content.SharedPreferences
import android.content.res.Configuration
import android.os.Build
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import com.answel.sdk.AnswelError
import com.answel.sdk.AnswelUser
import kotlinx.coroutines.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.Locale
import java.util.UUID

/**
 * The visitor session, as in sdk-core: a random session ID kept on the device, a signed
 * session token from `widgetSessions:boot`, refreshed before it expires.
 */
internal class SessionManager(
    private val context: Context,
    private val apiClient: AnswelAPIClient,
    private val workspaceId: String,
    private val configuredLanguage: String?
) {
    private val mutex = Mutex()

    @Volatile private var _visitorId: String? = null
    val visitorId: String? get() = _visitorId

    @Volatile private var _sessionId: String? = null
    val sessionId: String? get() = _sessionId

    @Volatile private var _sessionToken: String? = null
    val sessionToken: String? get() = _sessionToken

    @Volatile private var _isIdentified: Boolean = false
    val isIdentified: Boolean get() = _isIdentified

    /** Language of the messenger and the help center: one of the four widget languages. */
    val language: String = resolveLanguage(configuredLanguage, Locale.getDefault())

    private var refreshJob: Job? = null
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())

    private val prefs: SharedPreferences by lazy {
        try {
            val masterKey = MasterKey.Builder(context)
                .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                .build()

            EncryptedSharedPreferences.create(
                context,
                PREFS_NAME,
                masterKey,
                EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            )
        } catch (e: Exception) {
            context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        }
    }

    private val device: DeviceInfo by lazy {
        val isTablet = (context.resources.configuration.screenLayout and
            Configuration.SCREENLAYOUT_SIZE_MASK) >= Configuration.SCREENLAYOUT_SIZE_LARGE
        DeviceInfo(
            os = "Android ${Build.VERSION.RELEASE}",
            deviceType = if (isTablet) "tablet" else "mobile",
            appIdentifier = context.packageName
        )
    }

    /** Boots the session of this device, resuming its visitor when there is one. */
    suspend fun initializeSession() = mutex.withLock {
        // A session belongs to one workspace: switching workspace starts a new visitor.
        if (prefs.getString(KEY_WORKSPACE_ID, null) != workspaceId) {
            clearStoredSession()
        }
        val sessionId = prefs.getString(KEY_SESSION_ID, null) ?: newSessionId()
        val storedVisitorId = prefs.getString(KEY_VISITOR_ID, null)

        val response = try {
            apiClient.bootSession(sessionId, device, existingVisitorId = storedVisitorId)
        } catch (e: AnswelError.ServerError) {
            // The stored visitor can be gone (deleted, merged): start again from the session ID only.
            if (storedVisitorId == null || e.code == "WORKSPACE_READ_ONLY") throw e
            Logger.w("Stored visitor refused, booting without it", e)
            apiClient.bootSession(sessionId, device)
        }
        applyBoot(sessionId, response)
        _isIdentified = prefs.getBoolean(KEY_IS_IDENTIFIED, false)
        sendLanguage()
    }

    suspend fun identify(user: AnswelUser) = mutex.withLock {
        val currentVisitorId = _visitorId ?: throw AnswelError.NoVisitor
        val token = _sessionToken ?: throw AnswelError.NoVisitor

        val identifiedVisitorId = apiClient.identifyVisitor(currentVisitorId, token, user, device)
        // A verified identity can merge this visitor into its existing contact.
        if (identifiedVisitorId != null && identifiedVisitorId != currentVisitorId) {
            _visitorId = identifiedVisitorId
            prefs.edit().putString(KEY_VISITOR_ID, identifiedVisitorId).apply()
        }
        _isIdentified = true
        prefs.edit().putBoolean(KEY_IS_IDENTIFIED, true).apply()
    }

    /** Ends this visitor's session on the device and starts a new anonymous visitor. */
    suspend fun logout() = mutex.withLock {
        _sessionToken?.let { token ->
            try {
                apiClient.revokeSession(token)
            } catch (e: Exception) {
                Logger.w("Session revoke failed", e)
            }
        }
        stopRefreshTimer()
        clearStoredSession()

        val sessionId = newSessionId()
        val response = apiClient.bootSession(sessionId, device)
        applyBoot(sessionId, response)
        _isIdentified = false
        sendLanguage()
    }

    fun reset() {
        stopRefreshTimer()
        prefs.edit().clear().apply()
        _visitorId = null
        _sessionId = null
        _sessionToken = null
        _isIdentified = false
    }

    var pushToken: String?
        get() = prefs.getString(KEY_PUSH_TOKEN, null)
        set(value) {
            prefs.edit().apply { if (value == null) remove(KEY_PUSH_TOKEN) else putString(KEY_PUSH_TOKEN, value) }.apply()
        }

    private fun applyBoot(sessionId: String, response: AnswelAPIClient.BootSessionResponse) {
        _sessionId = sessionId
        _visitorId = response.visitorId
        _sessionToken = response.sessionToken
        prefs.edit()
            .putString(KEY_WORKSPACE_ID, workspaceId)
            .putString(KEY_SESSION_ID, sessionId)
            .putString(KEY_VISITOR_ID, response.visitorId)
            .apply()
        scheduleRefresh(response.expiresAt)
    }

    private suspend fun sendLanguage() {
        val visitorId = _visitorId ?: return
        val token = _sessionToken ?: return
        try {
            apiClient.setLanguage(visitorId, token, language)
        } catch (e: Exception) {
            Logger.w("Language update failed", e)
        }
    }

    private fun clearStoredSession() {
        prefs.edit()
            .remove(KEY_SESSION_ID)
            .remove(KEY_VISITOR_ID)
            .remove(KEY_IS_IDENTIFIED)
            .apply()
    }

    private fun scheduleRefresh(expiresAt: Long) {
        stopRefreshTimer()
        val delayMs = maxOf(MIN_REFRESH_DELAY_MS, expiresAt - System.currentTimeMillis() - REFRESH_MARGIN_MS)
        refreshJob = scope.launch {
            delay(delayMs)
            performRefresh()
        }
    }

    private suspend fun performRefresh() {
        val token = _sessionToken ?: return
        try {
            val result = apiClient.refreshSession(token)
            _sessionToken = result.sessionToken
            scheduleRefresh(result.expiresAt)
        } catch (e: Exception) {
            Logger.w("Session refresh failed, booting a new session", e)
            try {
                mutex.withLock {
                    val sessionId = _sessionId ?: return
                    applyBoot(sessionId, apiClient.bootSession(sessionId, device, existingVisitorId = _visitorId))
                }
            } catch (bootError: Exception) {
                Logger.e("Session reboot failed", bootError)
            }
        }
    }

    private fun stopRefreshTimer() {
        refreshJob?.cancel()
        refreshJob = null
    }

    companion object {
        private const val PREFS_NAME = "answel_session"
        private const val KEY_SESSION_ID = "session_id"
        private const val KEY_VISITOR_ID = "visitor_id"
        private const val KEY_WORKSPACE_ID = "workspace_id"
        private const val KEY_IS_IDENTIFIED = "is_identified"
        private const val KEY_PUSH_TOKEN = "push_token"
        private const val REFRESH_MARGIN_MS = 60_000L
        private const val MIN_REFRESH_DELAY_MS = 5_000L

        val SUPPORTED_LANGUAGES = setOf("en", "fr", "es", "de")

        /** A random, unguessable session ID (#269). */
        fun newSessionId(): String = "android_" + UUID.randomUUID().toString()

        fun resolveLanguage(configured: String?, locale: Locale): String {
            val candidate = (configured ?: locale.language).lowercase(Locale.ROOT).substringBefore('-')
            return if (candidate in SUPPORTED_LANGUAGES) candidate else "en"
        }
    }
}

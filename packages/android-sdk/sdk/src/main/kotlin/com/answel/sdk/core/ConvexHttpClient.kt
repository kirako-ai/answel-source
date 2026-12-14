package com.answel.sdk.core

import com.answel.sdk.AnswelError
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.URI
import java.util.concurrent.TimeUnit

/**
 * Calls answel backend functions through the Convex HTTP API
 * (`POST <url>/api/query`, `/api/mutation`, `/api/action`), the same functions the
 * JavaScript and React Native SDKs call through the Convex client.
 */
internal class ConvexHttpClient(
    convexUrl: String,
    private val httpClient: OkHttpClient = defaultHttpClient()
) {
    val baseUrl: String = normalizeConvexUrl(convexUrl)

    suspend fun query(path: String, args: JSONObject): Any? = call("query", path, args)

    suspend fun mutation(path: String, args: JSONObject): Any? = call("mutation", path, args)

    suspend fun action(path: String, args: JSONObject): Any? = call("action", path, args)

    private suspend fun call(kind: String, path: String, args: JSONObject): Any? =
        withContext(Dispatchers.IO) {
            val payload = JSONObject()
                .put("path", path)
                .put("args", args)
                .put("format", "json")

            val request = Request.Builder()
                .url("$baseUrl/api/$kind")
                .post(payload.toString().toRequestBody(JSON_MEDIA_TYPE))
                .header("Accept", "application/json")
                .build()

            val (statusCode, body) = try {
                httpClient.newCall(request).execute().use { response ->
                    response.code to (response.body?.string() ?: "")
                }
            } catch (e: IOException) {
                throw AnswelError.NetworkError(e)
            }

            parseResponse(path, statusCode, body)
        }

    companion object {
        private val JSON_MEDIA_TYPE = "application/json; charset=utf-8".toMediaType()

        // 10.0.2.2 is the host machine seen from the Android emulator.
        private val LOOPBACK_HTTP_HOSTS = setOf("localhost", "127.0.0.1", "10.0.2.2", "[::1]", "::1")

        private fun defaultHttpClient(): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(30, TimeUnit.SECONDS)
            .readTimeout(60, TimeUnit.SECONDS)
            .writeTimeout(30, TimeUnit.SECONDS)
            .build()

        /**
         * Same rule as the JavaScript SDK: https only, http allowed for local development.
         */
        fun normalizeConvexUrl(convexUrl: String): String {
            val trimmed = convexUrl.trim().trimEnd('/')
            require(trimmed.isNotEmpty()) { "convexUrl is required." }
            val uri = try {
                URI(trimmed)
            } catch (e: Exception) {
                throw IllegalArgumentException("convexUrl must be a valid URL.")
            }
            val scheme = uri.scheme?.lowercase()
            val host = uri.host?.lowercase()
            require(host != null && (scheme == "https" || scheme == "http")) {
                "convexUrl must be a valid https:// URL."
            }
            require(scheme == "https" || host in LOOPBACK_HTTP_HOSTS) {
                "Insecure http:// convexUrl is only allowed for local development (localhost, 10.0.2.2)."
            }
            return trimmed
        }

        /**
         * Reads a Convex HTTP API answer: `{status: "success", value}` or
         * `{status: "error", errorMessage, errorData}`.
         */
        fun parseResponse(path: String, statusCode: Int, body: String): Any? {
            val json = try {
                JSONObject(body)
            } catch (e: JSONException) {
                if (statusCode !in 200..299) {
                    throw AnswelError.ApiError(statusCode, body.take(500).ifBlank { null })
                }
                throw AnswelError.ParseError(e)
            }

            return when (json.optString("status")) {
                "success" -> fromJson(json.opt("value"))
                "error" -> {
                    val errorData = json.opt("errorData")
                    val code = (errorData as? JSONObject)?.optString("code")?.ifBlank { null }
                    val message = (errorData as? JSONObject)?.optString("message")?.ifBlank { null }
                        ?: (errorData as? String)
                        ?: json.optString("errorMessage").ifBlank { "Request to $path failed" }
                    throw AnswelError.ServerError(code, message)
                }
                else -> throw AnswelError.ApiError(statusCode, body.take(500).ifBlank { null })
            }
        }

        private fun fromJson(value: Any?): Any? = if (value == null || value == JSONObject.NULL) null else value
    }
}

/** Builds Convex arguments, leaving out null values (Convex `v.optional`). */
internal fun convexArgs(vararg pairs: Pair<String, Any?>): JSONObject {
    val json = JSONObject()
    for ((key, value) in pairs) {
        if (value != null) json.put(key, toJsonValue(value))
    }
    return json
}

/** Converts Kotlin values (maps, lists, primitives) to org.json values. */
internal fun toJsonValue(value: Any?): Any = when (value) {
    null -> JSONObject.NULL
    is JSONObject, is JSONArray, is String, is Boolean, is Int, is Long, is Double -> value
    is Float -> value.toDouble()
    is Number -> value.toDouble()
    is Map<*, *> -> JSONObject().apply {
        for ((k, v) in value) put(k.toString(), toJsonValue(v))
    }
    is Iterable<*> -> JSONArray().apply { value.forEach { put(toJsonValue(it)) } }
    is Array<*> -> JSONArray().apply { value.forEach { put(toJsonValue(it)) } }
    else -> value.toString()
}

internal fun JSONObject.optStringOrNull(key: String): String? =
    if (isNull(key)) null else optString(key).ifEmpty { null }

internal fun JSONObject.optLongOrNull(key: String): Long? =
    if (isNull(key) || !has(key)) null else optDouble(key).takeUnless { it.isNaN() }?.toLong()

internal fun JSONArray?.objects(): List<JSONObject> =
    if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

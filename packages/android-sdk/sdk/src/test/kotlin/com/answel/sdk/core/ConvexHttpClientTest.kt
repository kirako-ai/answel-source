package com.answel.sdk.core

import com.answel.sdk.AnswelError
import kotlinx.coroutines.test.runTest
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test

class ConvexHttpClientTest {

    private lateinit var server: MockWebServer
    private lateinit var client: ConvexHttpClient

    @Before
    fun setUp() {
        server = MockWebServer()
        server.start()
        // MockWebServer listens on localhost over http, which the client allows for development.
        client = ConvexHttpClient(server.url("/").toString())
    }

    @After
    fun tearDown() {
        server.shutdown()
    }

    @Test
    fun `mutation posts path, args and json format to the Convex HTTP API`() = runTest {
        server.enqueue(MockResponse().setBody("""{"status":"success","value":{"ok":true}}"""))

        val value = client.mutation("widgetSessions:boot", convexArgs("workspaceId" to "ws1", "missing" to null))

        val request = server.takeRequest()
        assertEquals("/api/mutation", request.path)
        val body = JSONObject(request.body.readUtf8())
        assertEquals("widgetSessions:boot", body.getString("path"))
        assertEquals("json", body.getString("format"))
        assertEquals("ws1", body.getJSONObject("args").getString("workspaceId"))
        assertFalse(body.getJSONObject("args").has("missing"))
        assertTrue((value as JSONObject).getBoolean("ok"))
    }

    @Test
    fun `query and action use their own endpoints`() = runTest {
        server.enqueue(MockResponse().setBody("""{"status":"success","value":[]}"""))
        server.enqueue(MockResponse().setBody("""{"status":"success","value":null}"""))

        assertTrue(client.query("messages:list", JSONObject()) is JSONArray)
        assertNull(client.action("aiAgentActions:generateResponse", JSONObject()))
        assertEquals("/api/query", server.takeRequest().path)
        assertEquals("/api/action", server.takeRequest().path)
    }

    @Test
    fun `application error exposes the answel error code`() = runTest {
        server.enqueue(
            MockResponse().setResponseCode(400).setBody(
                """{"status":"error","errorMessage":"Uncaught ConvexError","errorData":{"code":"PERMISSION_DENIED","message":"Origin not allowed"}}"""
            )
        )

        val error = try {
            client.mutation("widgetSessions:boot", JSONObject())
            null
        } catch (e: AnswelError.ServerError) {
            e
        }

        assertEquals("PERMISSION_DENIED", error?.code)
        assertEquals("Origin not allowed", error?.errorMessage)
    }

    @Test
    fun `error without data keeps the server message`() {
        val error = assertThrows(AnswelError.ServerError::class.java) {
            ConvexHttpClient.parseResponse("x:y", 500, """{"status":"error","errorMessage":"Server Error"}""")
        }
        assertNull(error.code)
        assertEquals("Server Error", error.errorMessage)
    }

    @Test
    fun `non JSON failure is an ApiError with the status code`() {
        val error = assertThrows(AnswelError.ApiError::class.java) {
            ConvexHttpClient.parseResponse("x:y", 502, "Bad gateway")
        }
        assertEquals(502, error.statusCode)
    }

    @Test
    fun `backend URL must be https except for local development`() {
        assertEquals("https://example.convex.cloud", ConvexHttpClient.normalizeConvexUrl(" https://example.convex.cloud/ "))
        assertEquals("http://10.0.2.2:3210", ConvexHttpClient.normalizeConvexUrl("http://10.0.2.2:3210"))
        assertThrows(IllegalArgumentException::class.java) {
            ConvexHttpClient.normalizeConvexUrl("http://example.convex.cloud")
        }
        assertThrows(IllegalArgumentException::class.java) { ConvexHttpClient.normalizeConvexUrl("") }
        assertThrows(IllegalArgumentException::class.java) { ConvexHttpClient.normalizeConvexUrl("not a url") }
    }

    @Test
    fun `kotlin values become JSON values`() {
        val args = convexArgs(
            "list" to listOf("a", 1),
            "map" to mapOf("k" to null, "n" to 2.5f),
            "flag" to true
        )
        assertEquals(2, args.getJSONArray("list").length())
        assertTrue(args.getJSONObject("map").isNull("k"))
        assertEquals(2.5, args.getJSONObject("map").getDouble("n"), 0.0)
        assertTrue(args.getBoolean("flag"))
    }
}

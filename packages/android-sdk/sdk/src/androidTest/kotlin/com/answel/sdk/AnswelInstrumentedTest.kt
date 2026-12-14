package com.answel.sdk

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AnswelInstrumentedTest {

    @Before
    fun setup() {
        Answel.reset()
    }

    @Test
    fun sdkIsNotReadyBeforeInitialization() {
        assertFalse(Answel.isReady)
    }

    @Test
    fun visitorIdIsNullBeforeInitialization() {
        assertNull(Answel.visitorId)
    }

    @Test
    fun themeReturnsDefaultWhenNotInitialized() {
        val theme = Answel.theme
        assertNotNull(theme)
    }

    @Test
    fun configCreatesValidInstance() {
        val config = AnswelConfig(
            workspaceId = "test-workspace",
            convexUrl = "https://test.convex.cloud"
        )
        assertEquals("test-workspace", config.workspaceId)
        assertEquals("https://test.convex.cloud", config.convexUrl)
    }

    @Test
    fun userRequiresUserIdOrEmail() {
        val user = AnswelUser(userId = "user-123")
        assertEquals("user-123", user.userId)
    }

    @Test
    fun themeFromHexParsesColors() {
        val theme = AnswelTheme.fromHex(primaryColor = "#FF5500")
        assertNotNull(theme.primaryColor)
    }
}

package com.answel.sdk.core

import org.junit.Assert.*
import org.junit.Test
import java.util.Locale

class SessionManagerTest {

    @Test
    fun `language is the configured one, then the device one, then English`() {
        assertEquals("de", SessionManager.resolveLanguage("de", Locale.FRANCE))
        assertEquals("fr", SessionManager.resolveLanguage(null, Locale.FRANCE))
        assertEquals("es", SessionManager.resolveLanguage("es-MX", Locale.US))
        assertEquals("en", SessionManager.resolveLanguage(null, Locale.JAPAN))
        assertEquals("en", SessionManager.resolveLanguage("it", Locale.FRANCE))
    }

    @Test
    fun `session ids are random and never look like server-created ones`() {
        val first = SessionManager.newSessionId()
        val second = SessionManager.newSessionId()
        assertNotEquals(first, second)
        assertTrue(first.startsWith("android_"))
        assertFalse(first.startsWith("email-") || first.startsWith("api-"))
        assertTrue(first.length > 30)
    }
}

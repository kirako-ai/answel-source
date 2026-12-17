package com.answel.sdk

import androidx.compose.ui.graphics.Color
import org.junit.Assert.*
import org.junit.Test

class AnswelThemeTest {

    @Test
    fun `default theme has expected primary color`() {
        val theme = AnswelTheme()
        assertEquals(Color(0xFF0A0A0A), theme.primaryColor)
    }

    @Test
    fun `fromHex without arguments gives the default theme`() {
        assertEquals(AnswelTheme(), AnswelTheme.fromHex())
    }

    @Test
    fun `default theme has expected bubble radius`() {
        val theme = AnswelTheme()
        assertEquals(16f, theme.messageBubbleRadius)
    }

    @Test
    fun `fromHex creates theme with correct colors`() {
        val theme = AnswelTheme.fromHex(
            primaryColor = "#FF0000"
        )
        assertEquals(Color(0xFFFF0000), theme.primaryColor)
    }

    @Test
    fun `fromHex handles colors without hash`() {
        val theme = AnswelTheme.fromHex(
            primaryColor = "00FF00"
        )
        assertEquals(Color(0xFF00FF00), theme.primaryColor)
    }

    @Test
    fun `custom theme preserves all values`() {
        val theme = AnswelTheme(
            primaryColor = Color.Red,
            messageBubbleRadius = 24f,
            buttonRadius = 8f,
            launcherSize = 64f
        )

        assertEquals(Color.Red, theme.primaryColor)
        assertEquals(24f, theme.messageBubbleRadius)
        assertEquals(8f, theme.buttonRadius)
        assertEquals(64f, theme.launcherSize)
    }
}

package com.answel.sdk.ui

import androidx.compose.ui.graphics.Color
import com.answel.sdk.AnswelTheme
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Same rules as the widget (docs/design/widget-maquette-v1.html) and the React Native SDK. */
class AnswelTokensTest {

    private val light = AnswelNeutrals.Light
    private val dark = AnswelNeutrals.Dark

    @Test
    fun `a readable client color fills buttons with white text`() {
        val blue = Color(0xFF2563EB)
        val brand = AnswelContrast.brandColors(blue, light.background, light.text, isDark = false)
        assertEquals(blue, brand.fill)
        assertEquals(AnswelContrast.White, brand.onFill)
        assertTrue(AnswelContrast.ratio(brand.accent, light.background) >= 4.5)
    }

    @Test
    fun `a color too close to the background is replaced by the text color`() {
        val graphite = Color(0xFF111317)
        val darkBrand = AnswelContrast.brandColors(graphite, dark.background, dark.text, isDark = true)
        assertEquals(dark.text, darkBrand.fill)
        assertEquals(AnswelContrast.NearBlack, darkBrand.onFill)

        val yellow = Color(0xFFFACC15)
        assertEquals(light.text, AnswelContrast.brandColors(yellow, light.background, light.text, false).fill)
        val darkYellow = AnswelContrast.brandColors(yellow, dark.background, dark.text, true)
        assertEquals(yellow, darkYellow.fill)
        assertEquals(AnswelContrast.NearBlack, darkYellow.onFill)
    }

    @Test
    fun `accent and text on fill stay readable for common colors`() {
        val swatches = listOf(0xFF111317, 0xFF2563EB, 0xFF059669, 0xFFEA580C, 0xFF7C3AED, 0xFFFACC15, 0xFFFFFFFF)
        for (hex in swatches) {
            for (neutrals in listOf(light, dark)) {
                val brand = AnswelContrast.brandColors(Color(hex), neutrals.background, neutrals.text, neutrals == dark)
                assertTrue(AnswelContrast.ratio(brand.fill, neutrals.background) >= 1.6)
                assertTrue(AnswelContrast.ratio(brand.accent, neutrals.background) >= 4.5)
                assertTrue(AnswelContrast.ratio(brand.onFill, brand.fill) >= 3.0)
            }
        }
    }

    @Test
    fun `hex parsing accepts only six digit colors`() {
        assertEquals(Color(0xFF792CD4), AnswelContrast.parseHex("#792cd4"))
        assertEquals(Color(0xFF792CD4), AnswelContrast.parseHex("792cd4"))
        assertNull(AnswelContrast.parseHex("purple"))
        assertNull(AnswelContrast.parseHex(null))
    }

    @Test
    fun `default theme follows the mode and takes the workspace color`() {
        val lightColors = resolveAnswelColors(AnswelTheme(), "#2563eb", isDark = false)
        assertEquals(light.background, lightColors.background)
        assertEquals(Color(0xFF2563EB), lightColors.fill)
        assertEquals(lightColors.fill, lightColors.userBubble)
        assertEquals(AnswelContrast.White, lightColors.onUserBubble)

        val darkColors = resolveAnswelColors(AnswelTheme(), null, isDark = true)
        assertEquals(dark.background, darkColors.background)
        assertEquals(dark.text, darkColors.text)
        assertEquals(dark.surface2, darkColors.agentBubble)
        assertEquals(dark.text, darkColors.fill)
        assertEquals(AnswelContrast.NearBlack, darkColors.onFill)
    }

    @Test
    fun `colors set by the app win over the workspace and the mode`() {
        val theme = AnswelTheme(primaryColor = Color(0xFF059669), backgroundColor = Color(0xFFFFFBEB))
        val colors = resolveAnswelColors(theme, "#2563eb", isDark = true)
        assertEquals(Color(0xFF059669), colors.fill)
        assertEquals(Color(0xFFFFFBEB), colors.background)
    }
}

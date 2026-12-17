package com.answel.sdk

import androidx.compose.ui.graphics.Color

/**
 * Theme configuration for Answel UI components.
 *
 * The defaults follow the answel grammar shared with the web widget: neutral surfaces, the text
 * color for buttons and the visitor's bubbles, pill buttons. A value left to its default follows
 * the light or dark mode (the workspace choice, else the device setting), and [primaryColor]
 * left to its default takes the workspace color. Buttons and the launcher use the primary color
 * with the widget's contrast rules: a color too close to the background is replaced by the text
 * color, and the text on it is white or near black, whichever reads best.
 *
 * @property primaryColor Primary brand color
 * @property onPrimaryColor Color for content on primary surfaces
 * @property userMessageColor Background color for user message bubbles
 * @property agentMessageColor Background color for agent message bubbles
 * @property backgroundColor Background color for screens
 * @property surfaceColor Surface color for cards and elevated elements
 * @property textColor Primary text color
 * @property secondaryTextColor Secondary/muted text color
 * @property messageBubbleRadius Corner radius for message bubbles in dp
 * @property buttonRadius Corner radius for buttons in dp (default: a pill)
 * @property launcherSize Size of the launcher FAB in dp
 */
data class AnswelTheme(
    val primaryColor: Color = Color(0xFF0A0A0A),
    val onPrimaryColor: Color = Color.White,
    val userMessageColor: Color = Color(0xFF0A0A0A),
    val agentMessageColor: Color = Color(0xFFF4F4F5),
    val backgroundColor: Color = Color.White,
    val surfaceColor: Color = Color(0xFFFAFAFA),
    val textColor: Color = Color(0xFF0A0A0A),
    val secondaryTextColor: Color = Color(0xFF6B6B6B),
    val messageBubbleRadius: Float = 16f,
    val buttonRadius: Float = 999f,
    val launcherSize: Float = 56f
) {
    companion object {
        /**
         * The default theme. From Java, use this or [fromHex]: Compose colors are not visible
         * to Java, so the constructor is not callable there.
         */
        @JvmStatic
        fun defaults(): AnswelTheme = AnswelTheme()

        /**
         * Create a theme from hex color strings ("#RRGGBB" or "#AARRGGBB").
         */
        @JvmStatic
        @JvmOverloads
        fun fromHex(
            primaryColor: String = "#0A0A0A",
            onPrimaryColor: String = "#FFFFFF",
            userMessageColor: String? = null,
            agentMessageColor: String = "#F4F4F5",
            backgroundColor: String = "#FFFFFF",
            surfaceColor: String = "#FAFAFA",
            textColor: String = "#0A0A0A",
            secondaryTextColor: String = "#6B6B6B"
        ): AnswelTheme {
            val primary = parseHexColor(primaryColor)
            return AnswelTheme(
                primaryColor = primary,
                onPrimaryColor = parseHexColor(onPrimaryColor),
                userMessageColor = userMessageColor?.let { parseHexColor(it) } ?: primary,
                agentMessageColor = parseHexColor(agentMessageColor),
                backgroundColor = parseHexColor(backgroundColor),
                surfaceColor = parseHexColor(surfaceColor),
                textColor = parseHexColor(textColor),
                secondaryTextColor = parseHexColor(secondaryTextColor)
            )
        }

        private fun parseHexColor(hex: String): Color {
            val colorString = hex.removePrefix("#")
            val colorLong = colorString.toLong(16)
            return when (colorString.length) {
                6 -> Color(0xFF000000 or colorLong)
                8 -> Color(colorLong)
                else -> Color(0xFF0A0A0A)
            }
        }
    }
}

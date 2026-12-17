package com.answel.sdk.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.answel.sdk.Answel
import com.answel.sdk.AnswelTheme
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow

/**
 * The answel visual grammar, shared with the web widget (docs/design/widget-maquette-v1.html):
 * radii, spacing and the monospaced caps label. Colors are in [AnswelNeutrals] and [AnswelColors].
 */
internal object AnswelTokens {
    val RadiusBadge = 6.dp
    val RadiusControl = 8.dp
    val RadiusInput = 10.dp
    val RadiusCard = 12.dp
    val RadiusPanel = 16.dp
    /** Corner of a bubble on its author's side. */
    val RadiusBubbleTail = 4.dp

    val SpaceXs = 4.dp
    val SpaceSm = 6.dp
    val SpaceMd = 8.dp
    val SpaceLg = 12.dp
    val SpaceXl = 16.dp
    val SpaceXxl = 24.dp

    val ButtonHeight = 44.dp
    val IconButtonSize = 32.dp

    /** Badges, statuses, times, section titles. */
    val LabelStyle = TextStyle(
        fontFamily = FontFamily.Monospace,
        fontWeight = FontWeight.Medium,
        fontSize = 10.5.sp,
        letterSpacing = 0.6.sp
    )
}

/** Neutrals of brand/tokens.css, and the status colors. */
internal data class AnswelNeutrals(
    val background: Color,
    val surface: Color,
    val surface2: Color,
    val border: Color,
    val borderStrong: Color,
    val text: Color,
    val muted: Color,
    val statusOpen: Color,
    val statusPending: Color,
    val statusError: Color
) {
    companion object {
        val Light = AnswelNeutrals(
            background = Color(0xFFFFFFFF),
            surface = Color(0xFFFAFAFA),
            surface2 = Color(0xFFF4F4F5),
            border = Color(0xFFE5E5E5),
            borderStrong = Color(0xFFD4D4D4),
            text = Color(0xFF0A0A0A),
            muted = Color(0xFF6B6B6B),
            statusOpen = Color(0xFF15803D),
            statusPending = Color(0xFFA16207),
            statusError = Color(0xFFDC2626)
        )

        val Dark = AnswelNeutrals(
            background = Color(0xFF0A0A0A),
            surface = Color(0xFF111111),
            surface2 = Color(0xFF171717),
            border = Color(0xFF262626),
            borderStrong = Color(0xFF3D3D3D),
            text = Color(0xFFEDEDED),
            muted = Color(0xFFA1A1A1),
            statusOpen = Color(0xFF4ADE80),
            statusPending = Color(0xFFFBBF24),
            statusError = Color(0xFFF87171)
        )
    }
}

/** The colors drawn from the client's color. */
internal data class AnswelBrandColors(
    /** Buttons, launcher, visitor bubbles. */
    val fill: Color,
    /** Text and icons on [fill]. */
    val onFill: Color,
    /** The client color as text on the background (AI badge, links). */
    val accent: Color
)

/** The widget's contrast rules (WCAG ratios). */
internal object AnswelContrast {
    const val MIN_FILL_CONTRAST = 1.6
    const val MIN_TEXT_CONTRAST = 4.5

    val White = Color(0xFFFFFFFF)
    val NearBlack = Color(0xFF0A0A0A)
    private val Black = Color(0xFF000000)

    /** "#rrggbb" or "rrggbb"; null for anything else. */
    fun parseHex(hex: String?): Color? {
        val digits = hex?.trim()?.removePrefix("#") ?: return null
        if (digits.length != 6) return null
        val value = digits.toLongOrNull(16) ?: return null
        return Color(0xFF000000 or value)
    }

    fun luminance(color: Color): Double {
        fun channel(value: Float): Double {
            val c = value.toDouble()
            return if (c <= 0.03928) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
        }
        return 0.2126 * channel(color.red) + 0.7152 * channel(color.green) + 0.0722 * channel(color.blue)
    }

    fun ratio(a: Color, b: Color): Double {
        val la = luminance(a)
        val lb = luminance(b)
        return (max(la, lb) + 0.05) / (min(la, lb) + 0.05)
    }

    /** Linear mix of [a] towards [b] (0 gives a, 1 gives b). */
    fun mix(a: Color, b: Color, amount: Float): Color = Color(
        red = a.red + (b.red - a.red) * amount,
        green = a.green + (b.green - a.green) * amount,
        blue = a.blue + (b.blue - a.blue) * amount,
        alpha = 1f
    )

    /** White or near black, whichever contrasts more with [color]. */
    fun readableOn(color: Color): Color =
        if (ratio(color, White) >= ratio(color, NearBlack)) White else NearBlack

    /**
     * - fill: the client color, unless its contrast with the background is under 1.6
     *   (a graphite in dark mode), then the text color;
     * - onFill: white or #0a0a0a by WCAG ratio;
     * - accent: fill mixed towards black (light) or white (dark) until 4.5:1 on the background.
     */
    fun brandColors(primary: Color?, background: Color, text: Color, isDark: Boolean): AnswelBrandColors {
        val candidate = primary ?: text
        val fill = if (ratio(candidate, background) < MIN_FILL_CONTRAST) text else candidate
        val target = if (isDark) White else Black
        var accent = fill
        var amount = 0f
        while (ratio(accent, background) < MIN_TEXT_CONTRAST && amount < 1f) {
            amount = min(1f, amount + 0.05f)
            accent = mix(fill, target, amount)
        }
        return AnswelBrandColors(fill = fill, onFill = readableOn(fill), accent = accent)
    }
}

/** The colors of the SDK screens, resolved for light or dark mode. */
internal data class AnswelColors(
    val isDark: Boolean,
    val background: Color,
    val surface: Color,
    val surface2: Color,
    val border: Color,
    val borderStrong: Color,
    val text: Color,
    val muted: Color,
    val fill: Color,
    val onFill: Color,
    val accent: Color,
    val userBubble: Color,
    val onUserBubble: Color,
    val agentBubble: Color,
    val statusOpen: Color,
    val statusPending: Color,
    val statusError: Color,
    val bubbleRadius: Dp,
    val buttonRadius: Dp,
    val launcherSize: Dp
)

/**
 * Resolves [theme] for light or dark mode. A value the app left to its default follows the
 * mode; the primary color left to its default takes the workspace color ([workspacePrimary]).
 */
internal fun resolveAnswelColors(theme: AnswelTheme, workspacePrimary: String?, isDark: Boolean): AnswelColors {
    val defaults = AnswelTheme()
    val neutrals = if (isDark) AnswelNeutrals.Dark else AnswelNeutrals.Light
    fun pick(value: Color, default: Color, neutral: Color) = if (value == default) neutral else value

    val background = pick(theme.backgroundColor, defaults.backgroundColor, neutrals.background)
    val text = pick(theme.textColor, defaults.textColor, neutrals.text)
    val primary = if (theme.primaryColor != defaults.primaryColor) {
        theme.primaryColor
    } else {
        AnswelContrast.parseHex(workspacePrimary)
    }
    val brand = AnswelContrast.brandColors(primary, background, text, isDark)
    val onFill = if (theme.onPrimaryColor != defaults.onPrimaryColor) theme.onPrimaryColor else brand.onFill
    val userBubble = if (theme.userMessageColor != defaults.userMessageColor) theme.userMessageColor else brand.fill

    return AnswelColors(
        isDark = isDark,
        background = background,
        surface = pick(theme.surfaceColor, defaults.surfaceColor, neutrals.surface),
        surface2 = neutrals.surface2,
        border = neutrals.border,
        borderStrong = neutrals.borderStrong,
        text = text,
        muted = pick(theme.secondaryTextColor, defaults.secondaryTextColor, neutrals.muted),
        fill = brand.fill,
        onFill = onFill,
        accent = brand.accent,
        userBubble = userBubble,
        onUserBubble = if (userBubble == brand.fill) onFill else AnswelContrast.readableOn(userBubble),
        agentBubble = pick(theme.agentMessageColor, defaults.agentMessageColor, neutrals.surface2),
        statusOpen = neutrals.statusOpen,
        statusPending = neutrals.statusPending,
        statusError = neutrals.statusError,
        bubbleRadius = theme.messageBubbleRadius.dp,
        buttonRadius = theme.buttonRadius.dp,
        launcherSize = theme.launcherSize.dp
    )
}

/** Material colors matching [AnswelColors], for the Material components of the screens. */
internal fun AnswelColors.toColorScheme(): ColorScheme {
    val base = if (isDark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = fill,
        onPrimary = onFill,
        primaryContainer = surface2,
        onPrimaryContainer = text,
        secondary = accent,
        onSecondary = onFill,
        background = background,
        onBackground = text,
        surface = background,
        onSurface = text,
        surfaceVariant = surface2,
        onSurfaceVariant = muted,
        surfaceTint = background,
        outline = borderStrong,
        outlineVariant = border,
        error = statusError
    )
}

internal val LocalAnswelColors = staticCompositionLocalOf<AnswelColors?> { null }

/** Light or dark as the workspace chose, else the device setting. */
@Composable
internal fun rememberAnswelColors(): AnswelColors {
    val theme = Answel.theme
    val settings = Answel.messengerSettingsInternal
    val isDark = when (settings?.themeMode) {
        "dark" -> true
        "light" -> false
        else -> isSystemInDarkTheme()
    }
    val workspacePrimary = settings?.primaryColor
    return remember(theme, workspacePrimary, isDark) {
        resolveAnswelColors(theme, workspacePrimary, isDark)
    }
}

/** The colors of the current answel screen. */
@Composable
internal fun answelColors(): AnswelColors = LocalAnswelColors.current ?: rememberAnswelColors()

/** Gives the answel colors to [content], and a Material theme that matches them. */
@Composable
internal fun AnswelThemed(content: @Composable () -> Unit) {
    val colors = rememberAnswelColors()
    CompositionLocalProvider(LocalAnswelColors provides colors) {
        MaterialTheme(
            colorScheme = colors.toColorScheme(),
            typography = MaterialTheme.typography,
            shapes = MaterialTheme.shapes,
            content = content
        )
    }
}

package com.answel.sdk

/**
 * Configuration for the answel SDK.
 *
 * @property workspaceId Your answel workspace ID (Settings > Installation in the answel app)
 * @property convexUrl The answel backend URL (https only; http is accepted for localhost and
 * 10.0.2.2, the host machine seen from the Android emulator)
 * @property theme Optional custom theme for UI components
 * @property debug Enable debug logging (default: false)
 * @property language Language of the messenger and of the help center articles: "en", "fr",
 * "es" or "de". Defaults to the device language when it is one of these, otherwise English.
 * The team's replies are translated into it by the backend when translation is enabled.
 */
data class AnswelConfig @JvmOverloads constructor(
    val workspaceId: String,
    val convexUrl: String,
    val theme: AnswelTheme = AnswelTheme(),
    val debug: Boolean = false,
    val language: String? = null
)

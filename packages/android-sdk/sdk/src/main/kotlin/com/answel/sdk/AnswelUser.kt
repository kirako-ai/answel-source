package com.answel.sdk

/**
 * User identification data for answel.
 *
 * @property userId Unique identifier for the user in your system
 * @property email User's email address
 * @property name User's display name
 * @property company User's company name
 * @property customAttributes Additional custom attributes for segmentation
 * @property userHash HMAC-SHA256 of [userId] computed on your server with the identity
 * verification secret (answel app, Settings > Security). Without it, the user is not verified:
 * answel never attaches this device to an existing contact, and a workspace that requires
 * verification refuses the identification.
 */
data class AnswelUser @JvmOverloads constructor(
    val userId: String? = null,
    val email: String? = null,
    val name: String? = null,
    val company: String? = null,
    val customAttributes: Map<String, Any?> = emptyMap(),
    val userHash: String? = null
) {
    init {
        require(userId != null || email != null) {
            "Either userId or email must be provided"
        }
    }
}

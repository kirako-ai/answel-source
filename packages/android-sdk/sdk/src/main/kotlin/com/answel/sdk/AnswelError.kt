package com.answel.sdk

/**
 * Errors that can occur when using the Answel SDK.
 */
sealed class AnswelError : Exception() {

    /**
     * SDK has not been initialized. Call Answel.initialize() first.
     */
    data object NotInitialized : AnswelError() {
        private fun readResolve(): Any = NotInitialized
        override val message: String = "SDK not initialized. Call Answel.initialize() first."
    }

    /**
     * No visitor session is available.
     */
    data object NoVisitor : AnswelError() {
        private fun readResolve(): Any = NoVisitor
        override val message: String = "No visitor session available."
    }

    /**
     * Invalid workspace ID provided.
     */
    data object InvalidWorkspace : AnswelError() {
        private fun readResolve(): Any = InvalidWorkspace
        override val message: String = "Invalid workspace ID."
    }

    /**
     * Network request failed.
     */
    data class NetworkError(override val cause: Throwable?) : AnswelError() {
        override val message: String = "Network request failed: ${cause?.message}"
    }

    /**
     * API returned an error response.
     */
    data class ApiError(val statusCode: Int, val errorMessage: String?) : AnswelError() {
        override val message: String = "API error ($statusCode): ${errorMessage ?: "Unknown error"}"
    }

    /**
     * The backend refused the call. [code] is the answel error code when there is one
     * (for example `NOT_AUTHENTICATED`, `PERMISSION_DENIED`, `WORKSPACE_READ_ONLY`).
     */
    data class ServerError(val code: String?, val errorMessage: String) : AnswelError() {
        override val message: String = if (code != null) "$code: $errorMessage" else errorMessage
    }

    /**
     * Failed to parse API response.
     */
    data class ParseError(override val cause: Throwable?) : AnswelError() {
        override val message: String = "Failed to parse response: ${cause?.message}"
    }
}

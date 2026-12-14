package com.answel.sdk

import org.junit.Assert.*
import org.junit.Test

class AnswelErrorTest {

    @Test
    fun `NotInitialized has correct message`() {
        val error = AnswelError.NotInitialized
        assertTrue(error.message!!.contains("not initialized"))
    }

    @Test
    fun `NoVisitor has correct message`() {
        val error = AnswelError.NoVisitor
        assertTrue(error.message!!.contains("visitor"))
    }

    @Test
    fun `InvalidWorkspace has correct message`() {
        val error = AnswelError.InvalidWorkspace
        assertTrue(error.message!!.contains("workspace"))
    }

    @Test
    fun `NetworkError includes cause message`() {
        val cause = Exception("Connection refused")
        val error = AnswelError.NetworkError(cause)
        assertTrue(error.message!!.contains("Connection refused"))
    }

    @Test
    fun `ApiError includes status code`() {
        val error = AnswelError.ApiError(404, "Not found")
        assertTrue(error.message!!.contains("404"))
        assertTrue(error.message!!.contains("Not found"))
    }

    @Test
    fun `ParseError includes cause message`() {
        val cause = Exception("Invalid JSON")
        val error = AnswelError.ParseError(cause)
        assertTrue(error.message!!.contains("Invalid JSON"))
    }

    @Test
    fun `ServerError includes the answel error code`() {
        val error = AnswelError.ServerError("NOT_AUTHENTICATED", "Identity verification failed")
        assertTrue(error.message!!.contains("NOT_AUTHENTICATED"))
        assertTrue(error.message!!.contains("Identity verification failed"))
    }
}

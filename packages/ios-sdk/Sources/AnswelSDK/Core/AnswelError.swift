import Foundation

/// Errors that can occur when using the answel SDK.
public enum AnswelError: LocalizedError {
    case notInitialized
    case noVisitor
    case invalidConfiguration(String)
    case networkError(Error)
    case invalidResponse
    /// The backend refused the call. `code` is the answel error code when there is one
    /// (for example `NOT_AUTHENTICATED`, `PERMISSION_DENIED`, `WORKSPACE_READ_ONLY`).
    case server(code: String?, message: String)
    case pushNotificationsFailed(Error)

    public var errorDescription: String? {
        switch self {
        case .notInitialized:
            return "answel SDK is not initialized. Call Answel.initialize() first."
        case .noVisitor:
            return "No visitor session available."
        case .invalidConfiguration(let message):
            return "Invalid answel configuration: \(message)"
        case .networkError(let error):
            return "Network error: \(error.localizedDescription)"
        case .invalidResponse:
            return "Invalid response from server."
        case .server(let code, let message):
            if let code = code {
                return "\(code): \(message)"
            }
            return message
        case .pushNotificationsFailed(let error):
            return "Push notification registration failed: \(error.localizedDescription)"
        }
    }

    /// The answel error code of a backend error, if any.
    public var code: String? {
        if case .server(let code, _) = self {
            return code
        }
        return nil
    }

    /// True when the session token is no longer valid and a new session must be booted.
    var isSessionError: Bool {
        guard let code = code else { return false }
        return code == "NOT_AUTHENTICATED" || code == "SESSION_EXPIRED"
    }
}

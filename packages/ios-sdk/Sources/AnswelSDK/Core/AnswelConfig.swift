import Foundation

/// Configuration for the answel SDK.
public struct AnswelConfig {
    /// The workspace ID of your answel account (Settings > Installation).
    public let workspaceId: String

    /// The address of the answel backend (Convex API address).
    public let convexUrl: String

    /// Optional theme. Without one, the SDK uses the workspace colors set in answel.
    public let theme: AnswelTheme?

    /// Optional language ("en", "fr", "es" or "de"). Without one, the SDK picks the first device
    /// language the workspace enabled, then the workspace default, then English, like the widget.
    public let language: String?

    /// Enable debug logging.
    public let debug: Bool

    public init(
        workspaceId: String,
        convexUrl: String,
        theme: AnswelTheme? = nil,
        language: String? = nil,
        debug: Bool = false
    ) {
        self.workspaceId = workspaceId
        self.convexUrl = convexUrl
        self.theme = theme
        self.language = language
        self.debug = debug
    }

    /// The backend address, checked: `https://`, or `http://` on localhost only, like the other SDKs.
    func validatedBackendURL() throws -> URL {
        let trimmed = convexUrl.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw AnswelError.invalidConfiguration("convexUrl is required.")
        }
        guard let url = URL(string: trimmed), let scheme = url.scheme?.lowercased(), let host = url.host?.lowercased() else {
            throw AnswelError.invalidConfiguration("convexUrl must be a valid URL.")
        }
        if scheme == "https" {
            return Self.withoutTrailingSlash(url)
        }
        if scheme == "http", ["localhost", "127.0.0.1", "::1"].contains(host) {
            return Self.withoutTrailingSlash(url)
        }
        throw AnswelError.invalidConfiguration("convexUrl must use https:// (http:// is only allowed on localhost).")
    }

    private static func withoutTrailingSlash(_ url: URL) -> URL {
        var string = url.absoluteString
        while string.hasSuffix("/") {
            string.removeLast()
        }
        return URL(string: string) ?? url
    }
}

import Foundation

/// User identification data for the answel SDK.
public struct AnswelUser {
    /// Unique identifier for the user in your system.
    public let userId: String?

    /// User's email address.
    public let email: String?

    /// User's display name.
    public let name: String?

    /// User's company name.
    public let company: String?

    /// HMAC-SHA256 of `userId` with the workspace's identity verification secret, computed on your
    /// server (Settings > Security). Only a verified identity links the session to an existing
    /// contact and their conversations on another device.
    public let userHash: String?

    /// Custom attributes for segmentation and personalization. A key set to `NSNull()` is removed
    /// from the contact; an omitted key keeps its stored value.
    public let customAttributes: [String: Any]?

    public init(
        userId: String? = nil,
        email: String? = nil,
        name: String? = nil,
        company: String? = nil,
        userHash: String? = nil,
        customAttributes: [String: Any]? = nil
    ) {
        self.userId = userId
        self.email = email
        self.name = name
        self.company = company
        self.userHash = userHash
        self.customAttributes = customAttributes
    }
}

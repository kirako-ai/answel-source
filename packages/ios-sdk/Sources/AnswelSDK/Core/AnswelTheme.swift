import SwiftUI

/// Theme customization for Answel UI components.
///
/// The defaults follow the answel grammar, in light and dark mode: neutral surfaces, the text
/// color for buttons and the visitor's bubbles, pill buttons. Buttons and the launcher use
/// `primaryColor` with the widget's contrast rules: a color too close to the background is
/// replaced by the text color, and the text on it is white or near black, whichever reads best.
public struct AnswelTheme {
    /// Primary brand color used for buttons, links, and accents
    public let primaryColor: Color

    /// Background color for the messenger
    public let backgroundColor: Color

    /// Secondary background color for cards and inputs
    public let secondaryBackgroundColor: Color

    /// Primary text color
    public let textColor: Color

    /// Secondary text color for subtitles and metadata
    public let secondaryTextColor: Color

    /// Color for user message bubbles
    public let userMessageColor: Color

    /// Color for agent message bubbles
    public let agentMessageColor: Color

    /// Text color for user message bubbles
    public let userMessageTextColor: Color

    /// Text color for agent message bubbles
    public let agentMessageTextColor: Color

    /// Corner radius for message bubbles
    public let messageBubbleRadius: CGFloat

    /// Corner radius for buttons (default: a pill)
    public let buttonRadius: CGFloat

    /// Font for body text
    public let bodyFont: Font

    /// Font for headings
    public let headingFont: Font

    /// Font for captions and metadata
    public let captionFont: Font

    public init(
        primaryColor: Color = AnswelTokens.text,
        backgroundColor: Color = AnswelTokens.background,
        secondaryBackgroundColor: Color = AnswelTokens.surface,
        textColor: Color = AnswelTokens.text,
        secondaryTextColor: Color = AnswelTokens.muted,
        userMessageColor: Color = AnswelTokens.text,
        agentMessageColor: Color = AnswelTokens.surface2,
        userMessageTextColor: Color = AnswelTokens.background,
        agentMessageTextColor: Color = AnswelTokens.text,
        messageBubbleRadius: CGFloat = 16,
        buttonRadius: CGFloat = AnswelTokens.radiusPill,
        bodyFont: Font = .body,
        headingFont: Font = .headline,
        captionFont: Font = .caption
    ) {
        self.primaryColor = primaryColor
        self.backgroundColor = backgroundColor
        self.secondaryBackgroundColor = secondaryBackgroundColor
        self.textColor = textColor
        self.secondaryTextColor = secondaryTextColor
        self.userMessageColor = userMessageColor
        self.agentMessageColor = agentMessageColor
        self.userMessageTextColor = userMessageTextColor
        self.agentMessageTextColor = agentMessageTextColor
        self.messageBubbleRadius = messageBubbleRadius
        self.buttonRadius = buttonRadius
        self.bodyFont = bodyFont
        self.headingFont = headingFont
        self.captionFont = captionFont
    }
}

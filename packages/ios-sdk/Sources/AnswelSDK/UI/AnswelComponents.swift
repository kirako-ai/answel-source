import SwiftUI

/// The messenger presented by `Answel.present()`: conversations, tickets and help center.
/// Embed it in your own screens to show the whole messenger without presenting it.
public struct AnswelRootView: View {
    @State private var tab: AnswelTab
    private let conversationId: String?
    private let ticketId: String?

    public init(initialTab: AnswelTab = .messages, conversationId: String? = nil, ticketId: String? = nil) {
        _tab = State(initialValue: initialTab)
        self.conversationId = conversationId
        self.ticketId = ticketId
    }

    public var body: some View {
        let strings = Answel.strings
        TabView(selection: $tab) {
            AnswelMessenger(openConversationId: conversationId)
                .tabItem { Label(strings.messages, systemImage: "bubble.left.and.bubble.right") }
                .tag(AnswelTab.messages)
            AnswelTickets(openTicketId: ticketId)
                .tabItem { Label(strings.tickets, systemImage: "ticket") }
                .tag(AnswelTab.tickets)
            AnswelHelpCenter()
                .tabItem { Label(strings.help, systemImage: "book") }
                .tag(AnswelTab.help)
        }
        // Neutral selection, as the widget tabs: the client color stays for buttons.
        .accentColor(Answel.theme.textColor)
        .background(Answel.theme.backgroundColor.ignoresSafeArea())
    }
}

/// "Done" button of the answel screens.
struct AnswelDoneButton: ToolbarContent {
    @Environment(\.dismiss) private var dismiss

    var body: some ToolbarContent {
        ToolbarItem(placement: .navigationBarTrailing) {
            Button(Answel.strings.done) {
                if AnswelPresenter.shared.isPresenting {
                    Answel.dismiss()
                } else {
                    dismiss()
                }
            }
        }
    }
}

struct AnswelErrorView: View {
    let retry: () -> Void

    var body: some View {
        VStack(spacing: AnswelTokens.spaceLG) {
            AnswelIconTile(systemImage: "exclamationmark.triangle", color: AnswelTokens.statusError)
            Text(Answel.strings.somethingWentWrong)
                .font(Answel.theme.bodyFont)
                .foregroundColor(Answel.theme.textColor)
            Button(action: retry) {
                Text(Answel.strings.retry)
                    .font(Answel.theme.bodyFont.weight(.medium))
                    .foregroundColor(Answel.theme.textColor)
                    .padding(.horizontal, AnswelTokens.spaceXL)
                    .frame(minHeight: AnswelTokens.iconButtonSize + 4)
                    .overlay(
                        AnswelRoundedShape(radius: AnswelTokens.radiusPill)
                            .stroke(AnswelTokens.borderStrong, lineWidth: 1)
                    )
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct AnswelEmptyView: View {
    let systemImage: String
    let title: String
    var message: String?

    var body: some View {
        VStack(spacing: AnswelTokens.spaceLG) {
            AnswelIconTile(systemImage: systemImage, color: Answel.theme.secondaryTextColor)
            Text(title)
                .font(Answel.theme.headingFont)
                .foregroundColor(Answel.theme.textColor)
            if let message = message {
                Text(message)
                    .font(Answel.theme.bodyFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
                    .multilineTextAlignment(.center)
            }
        }
        .padding()
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

/// Icon in a bordered tile, for the empty and error states.
struct AnswelIconTile: View {
    let systemImage: String
    var color: Color

    var body: some View {
        Image(systemName: systemImage)
            .font(.system(size: 20, weight: .medium))
            .foregroundColor(color)
            .frame(width: 48, height: 48)
            .background(
                RoundedRectangle(cornerRadius: AnswelTokens.radiusCard)
                    .fill(AnswelTokens.surface2)
            )
            .overlay(
                RoundedRectangle(cornerRadius: AnswelTokens.radiusCard)
                    .stroke(AnswelTokens.border, lineWidth: 1)
            )
            .accessibilityHidden(true)
    }
}

/// Text field and send button, in a bordered box.
struct AnswelComposer: View {
    @Binding var text: String
    let placeholder: String
    let isSending: Bool
    let onSend: () -> Void

    private var canSend: Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !isSending
    }

    var body: some View {
        let theme = Answel.theme
        HStack(spacing: AnswelTokens.spaceMD) {
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .font(theme.bodyFont)
                .foregroundColor(theme.textColor)
                .padding(.leading, AnswelTokens.spaceLG)
                .padding(.vertical, AnswelTokens.spaceML)
                .submitLabel(.send)
                .onSubmit { if canSend { onSend() } }

            Button(action: onSend) {
                ZStack {
                    Circle()
                        .fill(canSend ? theme.brandFill : AnswelTokens.surface2)
                    if isSending {
                        ProgressView()
                            .tint(theme.secondaryTextColor)
                    } else {
                        Image(systemName: "arrow.up")
                            .font(.system(size: 14, weight: .semibold))
                            .foregroundColor(canSend ? theme.onBrandFill : theme.secondaryTextColor)
                    }
                }
                .frame(width: AnswelTokens.iconButtonSize, height: AnswelTokens.iconButtonSize)
            }
            .disabled(!canSend)
            .accessibilityLabel(Answel.strings.send)
            .padding(.trailing, AnswelTokens.spaceSM)
        }
        .background(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel - 2)
                .fill(theme.backgroundColor)
        )
        .overlay(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel - 2)
                .stroke(AnswelTokens.border, lineWidth: 1)
        )
        .padding(.horizontal, AnswelTokens.spaceLG)
        .padding(.vertical, AnswelTokens.spaceMD)
        .background(theme.backgroundColor)
        .overlay(alignment: .top) {
            Rectangle()
                .fill(AnswelTokens.border)
                .frame(height: 1)
        }
    }
}

/// Inline Markdown (bold, italic, links, code) as written by the team, the AI agent and articles.
@MainActor
func answelMarkdown(_ string: String) -> Text {
    let options = AttributedString.MarkdownParsingOptions(interpretedSyntax: .inlineOnlyPreservingWhitespace)
    if let attributed = try? AttributedString(markdown: string, options: options) {
        return Text(attributed)
    }
    return Text(string)
}

@MainActor
func answelRelativeDate(_ timestampMs: Double) -> String {
    let formatter = RelativeDateTimeFormatter()
    formatter.unitsStyle = .abbreviated
    formatter.locale = Locale(identifier: Answel.languageCode)
    return formatter.localizedString(for: Date(timeIntervalSince1970: timestampMs / 1000), relativeTo: Date())
}

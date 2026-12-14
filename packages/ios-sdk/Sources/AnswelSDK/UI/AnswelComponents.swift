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
        .accentColor(Answel.theme.primaryColor)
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
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle")
                .font(.system(size: 36))
                .foregroundColor(Answel.theme.secondaryTextColor)
            Text(Answel.strings.somethingWentWrong)
                .font(Answel.theme.bodyFont)
                .foregroundColor(Answel.theme.textColor)
            Button(Answel.strings.retry, action: retry)
                .foregroundColor(Answel.theme.primaryColor)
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
        VStack(spacing: 12) {
            Image(systemName: systemImage)
                .font(.system(size: 44))
                .foregroundColor(Answel.theme.primaryColor)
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

/// Text field and send button.
struct AnswelComposer: View {
    @Binding var text: String
    let placeholder: String
    let isSending: Bool
    let onSend: () -> Void

    private var canSend: Bool {
        !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !isSending
    }

    var body: some View {
        HStack(spacing: 10) {
            TextField(placeholder, text: $text)
                .textFieldStyle(.plain)
                .padding(.horizontal, 12)
                .padding(.vertical, 9)
                .background(Answel.theme.secondaryBackgroundColor)
                .clipShape(RoundedRectangle(cornerRadius: 20))
                .submitLabel(.send)
                .onSubmit { if canSend { onSend() } }

            Button(action: onSend) {
                if isSending {
                    ProgressView()
                        .frame(width: 32, height: 32)
                } else {
                    Image(systemName: "arrow.up.circle.fill")
                        .font(.system(size: 32))
                        .foregroundColor(canSend ? Answel.theme.primaryColor : Answel.theme.secondaryTextColor)
                }
            }
            .disabled(!canSend)
            .accessibilityLabel(Answel.strings.send)
        }
        .padding(.horizontal)
        .padding(.vertical, 10)
        .background(Answel.theme.backgroundColor)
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

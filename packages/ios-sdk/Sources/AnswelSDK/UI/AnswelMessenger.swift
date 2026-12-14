import SwiftUI

/// The visitor's conversations, and the chat of each one.
/// Presented by `Answel.present()`, or embedded in your own screens.
public struct AnswelMessenger: View {
    @StateObject private var model = ConversationListModel()
    @State private var openConversationId: String?

    public init() {
        _openConversationId = State(initialValue: nil)
    }

    init(openConversationId: String?) {
        _openConversationId = State(initialValue: openConversationId)
    }

    public var body: some View {
        let strings = Answel.strings
        NavigationView {
            VStack(spacing: 0) {
                content
                Button(action: startConversation) {
                    HStack {
                        if model.isCreating {
                            ProgressView().tint(.white)
                        }
                        Text(strings.newConversation)
                            .fontWeight(.semibold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .foregroundColor(.white)
                    .background(Answel.theme.primaryColor)
                    .clipShape(RoundedRectangle(cornerRadius: Answel.theme.buttonRadius))
                }
                .disabled(model.isCreating)
                .padding()

                NavigationLink(
                    isActive: Binding(
                        get: { openConversationId != nil },
                        set: { active in
                            if !active {
                                openConversationId = nil
                                Task { await model.load() }
                            }
                        }
                    ),
                    destination: {
                        if let id = openConversationId {
                            AnswelConversationView(conversationId: id)
                        }
                    },
                    label: { EmptyView() }
                )
                .hidden()
            }
            .navigationTitle(strings.messages)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { AnswelDoneButton() }
        }
        .navigationViewStyle(.stack)
        .task { await model.load() }
    }

    @ViewBuilder
    private var content: some View {
        if model.isLoading && model.conversations.isEmpty {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if model.failed && model.conversations.isEmpty {
            AnswelErrorView { Task { await model.load() } }
        } else if model.conversations.isEmpty {
            AnswelEmptyView(
                systemImage: "bubble.left.and.bubble.right",
                title: Answel.strings.noConversations,
                message: Answel.strings.startConversationHint
            )
        } else {
            List(model.conversations) { conversation in
                NavigationLink(destination: AnswelConversationView(conversationId: conversation.id)) {
                    ConversationRow(conversation: conversation)
                }
            }
            .listStyle(.plain)
            .refreshable { await model.load() }
        }
    }

    private func startConversation() {
        Task {
            if let id = await model.create() {
                openConversationId = id
            }
        }
    }
}

@MainActor
final class ConversationListModel: ObservableObject {
    @Published var conversations: [ConversationData] = []
    @Published var isLoading = false
    @Published var isCreating = false
    @Published var failed = false

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let list = try await Answel.withSession { api, session in
                try await api.listConversations(visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            conversations = list.sorted { ($0.lastMessageAt ?? $0.createdAt) > ($1.lastMessageAt ?? $1.createdAt) }
            failed = false
        } catch {
            Answel.shared.log("Could not load conversations: \(error)", level: .error)
            failed = true
        }
    }

    func create() async -> String? {
        isCreating = true
        defer { isCreating = false }
        do {
            let conversation = try await Answel.withSession { api, session in
                try await api.createConversation(visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            return conversation.id
        } catch {
            Answel.shared.log("Could not start a conversation: \(error)", level: .error)
            failed = true
            return nil
        }
    }
}

private struct ConversationRow: View {
    let conversation: ConversationData

    var body: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                answelMarkdown(conversation.lastMessage?.content ?? Answel.strings.newConversation)
                    .font(Answel.theme.bodyFont)
                    .foregroundColor(Answel.theme.textColor)
                    .lineLimit(2)
                Text(answelRelativeDate(conversation.lastMessageAt ?? conversation.createdAt))
                    .font(Answel.theme.captionFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
            }
            Spacer()
            if let unread = conversation.unreadByVisitor, unread > 0 {
                Text("\(Int(unread))")
                    .font(.caption)
                    .foregroundColor(.white)
                    .padding(.horizontal, 8)
                    .padding(.vertical, 2)
                    .background(Answel.theme.primaryColor)
                    .clipShape(Capsule())
            }
        }
        .padding(.vertical, 4)
    }
}

// MARK: - Conversation

/// The chat of one conversation.
public struct AnswelConversationView: View {
    let conversationId: String
    @StateObject private var model = ConversationModel()

    public init(conversationId: String) {
        self.conversationId = conversationId
    }

    public var body: some View {
        let strings = Answel.strings
        VStack(spacing: 0) {
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(spacing: 8) {
                        ForEach(model.messages) { message in
                            MessageBubble(message: message)
                                .id(message.id)
                        }
                        if model.isAgentTyping {
                            HStack {
                                Text(strings.typing)
                                    .font(Answel.theme.captionFont)
                                    .foregroundColor(Answel.theme.secondaryTextColor)
                                Spacer()
                            }
                            .id("typing")
                        }
                    }
                    .padding()
                }
                .onChange(of: model.messages.count) { _ in
                    if let last = model.messages.last {
                        withAnimation { proxy.scrollTo(last.id, anchor: .bottom) }
                    }
                }
            }

            if model.failed && model.messages.isEmpty {
                AnswelErrorView { Task { await model.refresh(conversationId) } }
            }

            if model.isClosed {
                Text(strings.conversationClosed)
                    .font(Answel.theme.captionFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
                    .padding()
            } else {
                AnswelComposer(
                    text: $model.draft,
                    placeholder: strings.typeMessage,
                    isSending: model.isSending,
                    onSend: { Task { await model.send(conversationId) } }
                )
            }
        }
        .navigationTitle(strings.conversation)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { AnswelDoneButton() }
        .task { await model.run(conversationId) }
    }
}

@MainActor
final class ConversationModel: ObservableObject {
    @Published var messages: [MessageData] = []
    @Published var draft = ""
    @Published var isSending = false
    @Published var isAgentTyping = false
    @Published var isClosed = false
    @Published var failed = false

    private var aiEnabled: Bool?
    private var lastReadCount = 0

    /// Loads the messages, then reloads them every 3 seconds while the screen is shown.
    func run(_ conversationId: String) async {
        await refresh(conversationId)
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 3_000_000_000)
            guard !Task.isCancelled else { break }
            await refresh(conversationId)
        }
    }

    func refresh(_ conversationId: String) async {
        do {
            let latest = try await Answel.withSession { api, session in
                try await api.listMessages(conversationId: conversationId, visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            if latest != messages {
                messages = latest
            }
            failed = false
            await markAsReadIfNeeded(conversationId)
        } catch {
            Answel.shared.log("Could not load messages: \(error)", level: .error)
            failed = true
        }
    }

    func send(_ conversationId: String) async {
        let content = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !content.isEmpty, !isSending else { return }
        isSending = true
        draft = ""
        let history = messages

        do {
            try await Answel.withSession { api, session in
                try await api.sendMessage(conversationId: conversationId, visitorId: session.visitorId, sessionToken: session.sessionToken, content: content)
            }
            isSending = false
            await refresh(conversationId)
        } catch {
            Answel.shared.log("Could not send the message: \(error)", level: .error)
            draft = content
            isSending = false
            if case AnswelError.server(_, _) = error {
                await refreshClosedState(conversationId)
            }
            return
        }

        // As the widget: the AI agent answers first when the workspace turned it on.
        guard await isAIEnabled() else { return }
        isAgentTyping = true
        do {
            try await Answel.withSession { api, session in
                try await api.generateAIResponse(
                    conversationId: conversationId,
                    visitorId: session.visitorId,
                    sessionToken: session.sessionToken,
                    query: content,
                    history: history
                )
            }
        } catch {
            Answel.shared.log("AI response failed, handing off to a human: \(error)", level: .warning)
            _ = try? await Answel.withSession { api, session in
                try await api.handoffToHuman(
                    conversationId: conversationId,
                    visitorId: session.visitorId,
                    sessionToken: session.sessionToken,
                    reason: "AI generation failed"
                )
            }
        }
        isAgentTyping = false
        await refresh(conversationId)
    }

    private func isAIEnabled() async -> Bool {
        if let aiEnabled = aiEnabled {
            return aiEnabled
        }
        guard let api = Answel.shared.apiClient else { return false }
        async let ai = try? api.getAISettings()
        async let visitorAgent = try? api.getVisitorAgentSettings()
        let (aiSettings, visitorAgentSettings) = await (ai, visitorAgent)
        let enabled = aiSettings?.enabled == true || visitorAgentSettings?.enabled == true
        aiEnabled = enabled
        return enabled
    }

    private func markAsReadIfNeeded(_ conversationId: String) async {
        guard messages.count != lastReadCount else { return }
        lastReadCount = messages.count
        _ = try? await Answel.withSession { api, session in
            try await api.markAsRead(conversationId: conversationId, visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
    }

    private func refreshClosedState(_ conversationId: String) async {
        let conversations = try? await Answel.withSession { api, session in
            try await api.listConversations(visitorId: session.visitorId, sessionToken: session.sessionToken)
        }
        isClosed = conversations?.first(where: { $0.id == conversationId })?.isClosed ?? false
    }
}

private struct MessageBubble: View {
    let message: MessageData

    var body: some View {
        HStack {
            if message.isFromVisitor {
                Spacer(minLength: 60)
            }
            answelMarkdown(message.content)
                .font(Answel.theme.bodyFont)
                .foregroundColor(message.isFromVisitor ? Answel.theme.userMessageTextColor : Answel.theme.agentMessageTextColor)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .background(message.isFromVisitor ? Answel.theme.userMessageColor : Answel.theme.agentMessageColor)
                .clipShape(RoundedRectangle(cornerRadius: Answel.theme.messageBubbleRadius))
                .textSelection(.enabled)
            if !message.isFromVisitor {
                Spacer(minLength: 60)
            }
        }
    }
}

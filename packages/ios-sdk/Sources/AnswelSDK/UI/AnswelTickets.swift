import SwiftUI

/// The visitor's tickets: list, creation, and the comments of each ticket.
public struct AnswelTickets: View {
    @StateObject private var model = TicketListModel()
    @State private var openTicketId: String?
    @State private var showingNewTicket = false

    public init() {
        _openTicketId = State(initialValue: nil)
    }

    init(openTicketId: String?) {
        _openTicketId = State(initialValue: openTicketId)
    }

    public var body: some View {
        let strings = Answel.strings
        NavigationView {
            ZStack {
                content
                NavigationLink(
                    isActive: Binding(
                        get: { openTicketId != nil },
                        set: { active in
                            if !active {
                                openTicketId = nil
                                Task { await model.load() }
                            }
                        }
                    ),
                    destination: {
                        if let id = openTicketId {
                            AnswelTicketDetail(ticketId: id)
                        }
                    },
                    label: { EmptyView() }
                )
                .hidden()
            }
            .navigationTitle(strings.tickets)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button(action: { showingNewTicket = true }) {
                        Image(systemName: "plus")
                    }
                    .accessibilityLabel(strings.newTicket)
                }
                AnswelDoneButton()
            }
            .sheet(isPresented: $showingNewTicket) {
                NewTicketForm { ticketId in
                    showingNewTicket = false
                    openTicketId = ticketId
                }
            }
        }
        .navigationViewStyle(.stack)
        .task { await model.load() }
    }

    @ViewBuilder
    private var content: some View {
        if model.isLoading && model.tickets.isEmpty {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if model.failed && model.tickets.isEmpty {
            AnswelErrorView { Task { await model.load() } }
        } else if model.tickets.isEmpty {
            AnswelEmptyView(systemImage: "ticket", title: Answel.strings.noTickets)
        } else {
            List(model.tickets) { ticket in
                NavigationLink(destination: AnswelTicketDetail(ticketId: ticket.id)) {
                    TicketRow(ticket: ticket)
                }
            }
            .listStyle(.plain)
            .refreshable { await model.load() }
        }
    }
}

@MainActor
final class TicketListModel: ObservableObject {
    @Published var tickets: [TicketData] = []
    @Published var isLoading = false
    @Published var failed = false

    func load() async {
        isLoading = true
        defer { isLoading = false }
        do {
            let list = try await Answel.withSession { api, session in
                try await api.listTickets(visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            tickets = list.sorted { $0.updatedAt > $1.updatedAt }
            failed = false
        } catch {
            Answel.shared.log("Could not load tickets: \(error)", level: .error)
            failed = true
        }
    }
}

private struct TicketRow: View {
    let ticket: TicketData

    var body: some View {
        let strings = Answel.strings
        VStack(alignment: .leading, spacing: 4) {
            Text(strings.ticketSubject(ticket))
                .font(Answel.theme.bodyFont)
                .foregroundColor(Answel.theme.textColor)
                .lineLimit(2)
            HStack(spacing: 8) {
                TicketStatusBadge(status: ticket.status)
                Text(answelRelativeDate(ticket.updatedAt))
                    .font(Answel.theme.captionFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
            }
        }
        .padding(.vertical, 4)
    }
}

private struct TicketStatusBadge: View {
    let status: String

    var body: some View {
        Text(Answel.strings.ticketStatus(status))
            .font(.caption2.weight(.semibold))
            .padding(.horizontal, 8)
            .padding(.vertical, 2)
            .foregroundColor(status == "resolved" ? Answel.theme.secondaryTextColor : Answel.theme.primaryColor)
            .background(Answel.theme.secondaryBackgroundColor)
            .clipShape(Capsule())
    }
}

// MARK: - New ticket

private struct NewTicketForm: View {
    let onCreated: (String) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var subject = ""
    @State private var details = ""
    @State private var isCreating = false
    @State private var failed = false

    var body: some View {
        let strings = Answel.strings
        NavigationView {
            Form {
                TextField(strings.subject, text: $subject)
                Section(strings.description) {
                    TextEditor(text: $details)
                        .frame(minHeight: 120)
                }
                if failed {
                    Text(strings.somethingWentWrong)
                        .foregroundColor(.red)
                }
            }
            .navigationTitle(strings.newTicket)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .navigationBarLeading) {
                    Button(strings.cancel) { dismiss() }
                }
                ToolbarItem(placement: .navigationBarTrailing) {
                    if isCreating {
                        ProgressView()
                    } else {
                        Button(strings.create, action: create)
                            .disabled(subject.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
        }
        .navigationViewStyle(.stack)
    }

    private func create() {
        let subject = subject.trimmingCharacters(in: .whitespacesAndNewlines)
        let description = details.trimmingCharacters(in: .whitespacesAndNewlines)
        isCreating = true
        Task {
            defer { isCreating = false }
            do {
                let ticketId = try await Answel.withSession { api, session in
                    try await api.createTicket(
                        visitorId: session.visitorId,
                        sessionToken: session.sessionToken,
                        subject: subject,
                        description: description.isEmpty ? nil : description
                    )
                }
                onCreated(ticketId)
            } catch {
                Answel.shared.log("Could not create the ticket: \(error)", level: .error)
                failed = true
            }
        }
    }
}

// MARK: - Ticket detail

/// One ticket and its comments.
public struct AnswelTicketDetail: View {
    let ticketId: String
    @StateObject private var model = TicketDetailModel()

    public init(ticketId: String) {
        self.ticketId = ticketId
    }

    public var body: some View {
        let strings = Answel.strings
        VStack(spacing: 0) {
            if let ticket = model.ticket {
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        Text(strings.ticketSubject(ticket))
                            .font(.title3.weight(.semibold))
                            .foregroundColor(Answel.theme.textColor)
                        TicketStatusBadge(status: ticket.status)
                        if let description = ticket.description, !description.isEmpty {
                            answelMarkdown(description)
                                .font(Answel.theme.bodyFont)
                                .foregroundColor(Answel.theme.textColor)
                        }
                        Divider()
                        ForEach(model.comments) { comment in
                            CommentRow(comment: comment)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
                }
                if !ticket.isResolved {
                    AnswelComposer(
                        text: $model.draft,
                        placeholder: strings.reply,
                        isSending: model.isSending,
                        onSend: { Task { await model.reply(ticketId) } }
                    )
                }
            } else if model.failed {
                AnswelErrorView { Task { await model.refresh(ticketId) } }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .navigationTitle(strings.tickets)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { AnswelDoneButton() }
        .task { await model.run(ticketId) }
    }
}

@MainActor
final class TicketDetailModel: ObservableObject {
    @Published var ticket: TicketData?
    @Published var comments: [TicketCommentData] = []
    @Published var draft = ""
    @Published var isSending = false
    @Published var failed = false

    /// Loads the ticket, then reloads it every 5 seconds while the screen is shown.
    func run(_ ticketId: String) async {
        await refresh(ticketId)
        while !Task.isCancelled {
            try? await Task.sleep(nanoseconds: 5_000_000_000)
            guard !Task.isCancelled else { break }
            await refresh(ticketId)
        }
    }

    func refresh(_ ticketId: String) async {
        do {
            let (ticket, comments) = try await Answel.withSession { api, session in
                async let ticket = api.getTicket(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken)
                async let comments = api.listTicketComments(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken)
                return try await (ticket, comments)
            }
            self.ticket = ticket
            self.comments = comments.sorted { $0.createdAt < $1.createdAt }
            failed = ticket == nil
        } catch {
            Answel.shared.log("Could not load the ticket: \(error)", level: .error)
            failed = true
        }
    }

    func reply(_ ticketId: String) async {
        let content = draft.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !content.isEmpty, !isSending else { return }
        isSending = true
        draft = ""
        do {
            try await Answel.withSession { api, session in
                try await api.addTicketComment(ticketId: ticketId, visitorId: session.visitorId, sessionToken: session.sessionToken, content: content)
            }
        } catch {
            Answel.shared.log("Could not send the reply: \(error)", level: .error)
            draft = content
        }
        isSending = false
        await refresh(ticketId)
    }
}

private struct CommentRow: View {
    let comment: TicketCommentData

    var body: some View {
        let fromVisitor = comment.authorType == "visitor"
        HStack {
            if fromVisitor { Spacer(minLength: 40) }
            VStack(alignment: fromVisitor ? .trailing : .leading, spacing: 4) {
                answelMarkdown(Answel.strings.ticketComment(comment))
                    .font(Answel.theme.bodyFont)
                    .foregroundColor(fromVisitor ? Answel.theme.userMessageTextColor : Answel.theme.agentMessageTextColor)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 8)
                    .background(fromVisitor ? Answel.theme.userMessageColor : Answel.theme.agentMessageColor)
                    .clipShape(RoundedRectangle(cornerRadius: Answel.theme.messageBubbleRadius))
                Text(answelRelativeDate(comment.createdAt))
                    .font(Answel.theme.captionFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
            }
            if !fromVisitor { Spacer(minLength: 40) }
        }
    }
}

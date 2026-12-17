import SwiftUI

/// The help center: published articles, in the visitor's language when translated, and search.
public struct AnswelHelpCenter: View {
    @StateObject private var model = HelpCenterModel()

    public init() {}

    public var body: some View {
        let strings = Answel.strings
        NavigationView {
            content
                .background(Answel.theme.backgroundColor.ignoresSafeArea())
                .navigationTitle(strings.help)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    AnswelHeaderTitle(title: strings.help)
                    AnswelDoneButton()
                }
                .searchable(text: $model.query, prompt: strings.searchArticles)
                .onChange(of: model.query) { _ in model.search() }
        }
        .navigationViewStyle(.stack)
        .task { await model.load() }
    }

    @ViewBuilder
    private var content: some View {
        if model.isLoading && model.articles.isEmpty {
            ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
        } else if model.failed && model.articles.isEmpty {
            AnswelErrorView { Task { await model.load() } }
        } else if model.articles.isEmpty && model.query.isEmpty {
            AnswelEmptyView(systemImage: "book.closed", title: Answel.strings.noArticles)
        } else {
            List(model.displayed) { article in
                NavigationLink(destination: ArticleDetail(article: article)) {
                    HStack(alignment: .top, spacing: AnswelTokens.spaceLG) {
                        Image(systemName: "doc.text")
                            .font(.system(size: 15))
                            .foregroundColor(Answel.theme.secondaryTextColor)
                            .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: AnswelTokens.spaceXS) {
                            Text(article.title)
                                .font(Answel.theme.headingFont)
                                .foregroundColor(Answel.theme.textColor)
                            answelMarkdown(article.content)
                                .font(Answel.theme.captionFont)
                                .foregroundColor(Answel.theme.secondaryTextColor)
                                .lineLimit(2)
                        }
                    }
                    .padding(.vertical, AnswelTokens.spaceSM)
                }
                .listRowBackground(Answel.theme.backgroundColor)
                .listRowSeparatorTint(AnswelTokens.border)
            }
            .listStyle(.plain)
            .overlay {
                if !model.query.isEmpty && model.displayed.isEmpty && !model.isSearching {
                    Text(Answel.strings.noResults)
                        .foregroundColor(Answel.theme.secondaryTextColor)
                }
            }
        }
    }
}

@MainActor
final class HelpCenterModel: ObservableObject {
    @Published var articles: [ArticleData] = []
    @Published var results: [ArticleData] = []
    @Published var query = ""
    @Published var isLoading = false
    @Published var isSearching = false
    @Published var failed = false

    private var searchTask: Task<Void, Never>?

    var displayed: [ArticleData] {
        query.isEmpty ? articles : results
    }

    func load() async {
        isLoading = true
        defer { isLoading = false }
        let language = Answel.languageCode
        do {
            articles = try await Answel.withSession { api, session in
                try await api.listArticles(visitorId: session.visitorId, sessionToken: session.sessionToken, language: language)
            }
            failed = false
        } catch {
            Answel.shared.log("Could not load articles: \(error)", level: .error)
            failed = true
        }
    }

    func search() {
        searchTask?.cancel()
        let query = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty else {
            results = []
            return
        }
        let language = Answel.languageCode
        searchTask = Task {
            try? await Task.sleep(nanoseconds: 300_000_000)
            guard !Task.isCancelled else { return }
            isSearching = true
            defer { isSearching = false }
            do {
                let found = try await Answel.withSession { api, session in
                    try await api.searchArticles(visitorId: session.visitorId, sessionToken: session.sessionToken, query: query, language: language)
                }
                if !Task.isCancelled {
                    results = found
                }
            } catch {
                let lowered = query.lowercased()
                results = articles.filter {
                    $0.title.lowercased().contains(lowered) || $0.content.lowercased().contains(lowered)
                }
            }
        }
    }
}

private struct ArticleDetail: View {
    let article: ArticleData

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(article.title)
                    .font(.title2.weight(.bold))
                    .foregroundColor(Answel.theme.textColor)
                answelMarkdown(article.content)
                    .font(Answel.theme.bodyFont)
                    .foregroundColor(Answel.theme.textColor)
                    .textSelection(.enabled)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
        }
        .background(Answel.theme.backgroundColor.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar { AnswelDoneButton() }
    }
}

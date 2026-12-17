import SwiftUI

/// A swipeable carousel view for onboarding and engagement content.
public struct AnswelCarousel: View {
    let carouselId: String
    @StateObject private var viewModel = CarouselViewModel()
    @Environment(\.dismiss) private var dismiss

    public init(carouselId: String) {
        self.carouselId = carouselId
    }

    public var body: some View {
        ZStack {
            AnswelTokens.scrim
                .ignoresSafeArea()
                .onTapGesture {
                    dismissCarousel()
                }

            if viewModel.isLoading {
                ProgressView()
                    .tint(.white)
            } else if let carousel = viewModel.carousel {
                CarouselContent(
                    carousel: carousel,
                    currentIndex: $viewModel.currentIndex,
                    onDismiss: dismissCarousel,
                    onButtonTap: { button in
                        handleButtonTap(button)
                    }
                )
            } else if viewModel.error != nil {
                VStack(spacing: AnswelTokens.spaceLG) {
                    AnswelIconTile(systemImage: "exclamationmark.triangle", color: AnswelTokens.statusError)

                    Text(Answel.strings.somethingWentWrong)
                        .font(Answel.theme.bodyFont)
                        .foregroundColor(Answel.theme.textColor)

                    AnswelPillButton(title: Answel.strings.close) {
                        dismissCarousel()
                    }
                }
                .padding(AnswelTokens.spaceXXL)
                .background(
                    RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel)
                        .fill(Answel.theme.backgroundColor)
                )
                .overlay(
                    RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel)
                        .stroke(AnswelTokens.border, lineWidth: 1)
                )
                .padding(AnswelTokens.spaceXL)
            }
        }
        .task {
            await viewModel.loadCarousel(id: carouselId)
        }
    }

    private func dismissCarousel() {
        Task { await viewModel.record("dismissed") }
        close()
    }

    private func close() {
        if AnswelPresenter.shared.isPresenting {
            Answel.dismiss()
        } else {
            dismiss()
        }
    }

    private func handleButtonTap(_ button: CarouselButton) {
        switch button.action {
        case "dismiss":
            Task { await viewModel.record(viewModel.isLastScreen ? "completed" : "dismissed") }
            close()
        case "next":
            if viewModel.isLastScreen {
                Task { await viewModel.record("completed") }
                close()
            } else {
                viewModel.nextScreen()
            }
        case "url":
            if let urlString = button.url, let url = URL(string: urlString) {
                UIApplication.shared.open(url)
            }
        case "deeplink":
            if let deepLink = button.deepLink, let url = URL(string: deepLink) {
                UIApplication.shared.open(url)
            }
        default:
            break
        }
    }
}

// MARK: - View Model

@MainActor
final class CarouselViewModel: ObservableObject {
    @Published var carousel: CarouselData?
    @Published var currentIndex = 0
    @Published var isLoading = false
    @Published var error: Error?

    private var carouselId: String?

    var isLastScreen: Bool {
        guard let carousel = carousel else { return true }
        return currentIndex >= carousel.screens.count - 1
    }

    /// Carousels are read from the visitor's active carousels (`carousels:listActive`).
    func loadCarousel(id: String) async {
        carouselId = id
        isLoading = true
        defer { isLoading = false }
        do {
            let active = try await Answel.withSession { api, session in
                try await api.listActiveCarousels(visitorId: session.visitorId, sessionToken: session.sessionToken)
            }
            guard let carousel = active.first(where: { $0.id == id }) else {
                throw AnswelError.server(code: "NOT_FOUND", message: "Carousel not found or not active for this visitor")
            }
            self.carousel = carousel
            await record("shown")
        } catch {
            Answel.shared.log("Could not load the carousel: \(error)", level: .error)
            self.error = error
        }
    }

    func nextScreen() {
        guard let carousel = carousel, currentIndex < carousel.screens.count - 1 else { return }
        withAnimation {
            currentIndex += 1
        }
    }

    /// Records "shown", "completed" or "dismissed".
    func record(_ action: String) async {
        guard let carouselId = carouselId, carousel != nil else { return }
        let screenIndex = currentIndex
        _ = try? await Answel.withSession { api, session in
            try await api.recordCarouselImpression(
                carouselId: carouselId,
                visitorId: session.visitorId,
                sessionToken: session.sessionToken,
                action: action,
                screenIndex: screenIndex
            )
        }
    }
}

// MARK: - Carousel Content

private struct CarouselContent: View {
    let carousel: CarouselData
    @Binding var currentIndex: Int
    let onDismiss: () -> Void
    let onButtonTap: (CarouselButton) -> Void

    var body: some View {
        VStack(spacing: 0) {
            // Close button
            HStack {
                Spacer()
                Button(action: onDismiss) {
                    Image(systemName: "xmark")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundColor(Answel.theme.secondaryTextColor)
                        .frame(width: AnswelTokens.iconButtonSize, height: AnswelTokens.iconButtonSize)
                        .background(Circle().fill(AnswelTokens.surface2))
                }
                .accessibilityLabel(Answel.strings.close)
                .padding(AnswelTokens.spaceLG)
            }

            // Content
            TabView(selection: $currentIndex) {
                ForEach(Array(carousel.screens.enumerated()), id: \.element.id) { index, screen in
                    CarouselScreenView(
                        screen: screen,
                        onButtonTap: onButtonTap
                    )
                    .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))

            // Page indicator
            if carousel.screens.count > 1 {
                HStack(spacing: AnswelTokens.spaceSM) {
                    ForEach(0..<carousel.screens.count, id: \.self) { index in
                        Capsule()
                            .fill(index == currentIndex ? Answel.theme.textColor : AnswelTokens.borderStrong)
                            .frame(width: index == currentIndex ? 16 : 6, height: 6)
                    }
                }
                .padding(.bottom, AnswelTokens.spaceXL)
            }
        }
        .background(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel)
                .fill(Answel.theme.backgroundColor)
        )
        .overlay(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusPanel)
                .stroke(AnswelTokens.border, lineWidth: 1)
        )
        .padding(AnswelTokens.spaceXL)
    }
}

private struct CarouselScreenView: View {
    let screen: CarouselScreen
    let onButtonTap: (CarouselButton) -> Void

    var body: some View {
        VStack(spacing: 20) {
            if let imageUrl = screen.imageUrl, let url = URL(string: imageUrl) {
                AsyncImage(url: url) { image in
                    image
                        .resizable()
                        .aspectRatio(contentMode: .fit)
                } placeholder: {
                    ProgressView()
                }
                .frame(maxHeight: 200)
                .clipShape(RoundedRectangle(cornerRadius: AnswelTokens.radiusCard))
            }

            if let title = screen.title {
                Text(title)
                    .font(.title2)
                    .fontWeight(.bold)
                    .foregroundColor(Answel.theme.textColor)
                    .multilineTextAlignment(.center)
            }

            if let body = screen.body {
                Text(body)
                    .font(Answel.theme.bodyFont)
                    .foregroundColor(Answel.theme.secondaryTextColor)
                    .multilineTextAlignment(.center)
            }

            Spacer()

            if let buttons = screen.buttons {
                VStack(spacing: AnswelTokens.spaceMD) {
                    ForEach(Array(buttons.enumerated()), id: \.offset) { _, button in
                        AnswelPillButton(title: button.text) {
                            onButtonTap(button)
                        }
                    }
                }
            }
        }
        .padding()
    }
}


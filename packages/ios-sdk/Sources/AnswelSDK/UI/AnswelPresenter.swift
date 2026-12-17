import SwiftUI
import UIKit

/// The tabs of the messenger.
public enum AnswelTab: Hashable {
    case messages
    case tickets
    case help
}

/// Presents the answel screens over the app, from the top-most view controller, so that
/// `Answel.present()` works in SwiftUI and UIKit apps without any view to add.
@MainActor
final class AnswelPresenter {
    static let shared = AnswelPresenter()

    private weak var presented: UIViewController?

    private init() {}

    func present(tab: AnswelTab, conversationId: String? = nil, ticketId: String? = nil) {
        let root = AnswelRootView(initialTab: tab, conversationId: conversationId, ticketId: ticketId)
        let controller = UIHostingController(rootView: root)
        controller.overrideUserInterfaceStyle = Answel.interfaceStyle
        controller.modalPresentationStyle = .pageSheet
        if let sheet = controller.sheetPresentationController {
            sheet.detents = [.large()]
            sheet.prefersGrabberVisible = true
        }
        show(controller)
    }

    func presentCarousel(id: String) {
        let controller = UIHostingController(rootView: AnswelCarousel(carouselId: id))
        controller.overrideUserInterfaceStyle = Answel.interfaceStyle
        controller.modalPresentationStyle = .overFullScreen
        controller.view.backgroundColor = .clear
        show(controller)
    }

    var isPresenting: Bool {
        presented?.presentingViewController != nil
    }

    func dismiss() {
        presented?.dismiss(animated: true)
        presented = nil
    }

    private func show(_ controller: UIViewController) {
        let present = { [weak self] in
            guard let top = Self.topViewController() else { return }
            top.present(controller, animated: true)
            self?.presented = controller
        }
        if let current = presented, current.presentingViewController != nil {
            current.dismiss(animated: false, completion: present)
        } else {
            present()
        }
    }

    static func topViewController() -> UIViewController? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let window = scenes
            .sorted { lhs, _ in lhs.activationState == .foregroundActive }
            .flatMap(\.windows)
            .first(where: \.isKeyWindow) ?? scenes.first?.windows.first
        var top = window?.rootViewController
        while let next = top?.presentedViewController, !next.isBeingDismissed {
            top = next
        }
        return top
    }
}

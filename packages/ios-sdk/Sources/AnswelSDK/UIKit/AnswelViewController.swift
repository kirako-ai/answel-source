import UIKit
import SwiftUI

/// Hosts a SwiftUI answel screen in a UIKit view controller.
open class AnswelHostingViewController<Content: View>: UIViewController {
    private let content: Content

    init(content: Content) {
        self.content = content
        super.init(nibName: nil, bundle: nil)
    }

    required public init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    open override func viewDidLoad() {
        super.viewDidLoad()
        let hostingController = UIHostingController(rootView: content)
        hostingController.overrideUserInterfaceStyle = Answel.interfaceStyle
        hostingController.view.backgroundColor = .clear
        addChild(hostingController)
        view.addSubview(hostingController.view)
        hostingController.view.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            hostingController.view.topAnchor.constraint(equalTo: view.topAnchor),
            hostingController.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            hostingController.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            hostingController.view.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        hostingController.didMove(toParent: self)
    }
}

/// The messenger (conversations, tickets, help center) in a UIKit view controller.
public final class AnswelViewController: AnswelHostingViewController<AnswelRootView> {
    public init(tab: AnswelTab = .messages) {
        super.init(content: AnswelRootView(initialTab: tab))
    }

    required public init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}

/// The help center in a UIKit view controller.
public final class AnswelHelpCenterViewController: AnswelHostingViewController<AnswelHelpCenter> {
    public init() {
        super.init(content: AnswelHelpCenter())
    }

    required public init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }
}

/// A carousel in a UIKit view controller, to present over full screen.
public final class AnswelCarouselViewController: AnswelHostingViewController<AnswelCarousel> {
    public init(carouselId: String) {
        super.init(content: AnswelCarousel(carouselId: carouselId))
        modalPresentationStyle = .overFullScreen
    }

    required public init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    public override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
    }
}

/// The floating launcher button, to add as a child view controller in UIKit apps.
public final class AnswelLauncherViewController: AnswelHostingViewController<AnswelLauncher> {
    public init(size: CGFloat = 56) {
        super.init(content: AnswelLauncher(size: size))
    }

    required public init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    public override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .clear
    }
}

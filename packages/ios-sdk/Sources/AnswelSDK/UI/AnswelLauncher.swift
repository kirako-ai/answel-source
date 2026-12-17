import SwiftUI

/// A floating button that opens the answel messenger, flat and filled with the client color.
/// Hidden when the workspace turned the messenger off for mobile apps.
public struct AnswelLauncher: View {
    private let size: CGFloat
    private let padding: EdgeInsets

    /// - Parameters:
    ///   - size: The size of the button (default: 56)
    ///   - padding: Padding from the screen edges
    public init(
        size: CGFloat = 56,
        padding: EdgeInsets = EdgeInsets(top: 0, leading: 0, bottom: 16, trailing: 16)
    ) {
        self.size = size
        self.padding = padding
    }

    public var body: some View {
        VStack {
            Spacer()
            HStack {
                Spacer()
                if Answel.isMobileEnabled {
                    let theme = Answel.theme
                    Button(action: { Answel.present() }) {
                        // Flat, as the widget launcher: the client color, no shadow.
                        ZStack {
                            Circle()
                                .fill(theme.brandFill)
                                .frame(width: size, height: size)
                            Image(systemName: "bubble.left.fill")
                                .font(.system(size: size * 0.38, weight: .semibold))
                                .foregroundColor(theme.onBrandFill)
                        }
                    }
                    .accessibilityLabel(Answel.strings.messages)
                    .padding(padding)
                }
            }
        }
    }
}

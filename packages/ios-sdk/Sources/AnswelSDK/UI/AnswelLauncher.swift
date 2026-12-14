import SwiftUI

/// A floating button that opens the answel messenger.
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
                    Button(action: { Answel.present() }) {
                        ZStack {
                            Circle()
                                .fill(Answel.theme.primaryColor)
                                .frame(width: size, height: size)
                                .shadow(color: .black.opacity(0.2), radius: 4, x: 0, y: 2)
                            Image(systemName: "message.fill")
                                .font(.system(size: size * 0.4))
                                .foregroundColor(.white)
                        }
                    }
                    .accessibilityLabel(Answel.strings.messages)
                    .padding(padding)
                }
            }
        }
    }
}

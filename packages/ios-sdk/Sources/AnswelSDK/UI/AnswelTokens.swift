import SwiftUI
import UIKit

/// The answel visual grammar, shared with the web widget (docs/design/widget-maquette-v1.html):
/// neutrals for light and dark, radii, spacing, label font, status colors.
/// The client's color only fills buttons, the launcher and the visitor's bubbles.
@usableFromInline
enum AnswelTokens {
    // MARK: Radii

    static let radiusBadge: CGFloat = 6
    static let radiusControl: CGFloat = 8
    static let radiusInput: CGFloat = 10
    static let radiusCard: CGFloat = 12
    static let radiusPanel: CGFloat = 16
    static let radiusBubble: CGFloat = 16
    /// Corner of a bubble on its author's side.
    static let radiusBubbleTail: CGFloat = 4
    /// Clamped to half the height by `AnswelRoundedShape`: a pill.
    @usableFromInline static let radiusPill: CGFloat = 999

    // MARK: Spacing

    static let spaceXS: CGFloat = 4
    static let spaceSM: CGFloat = 6
    static let spaceMD: CGFloat = 8
    static let spaceML: CGFloat = 10
    static let spaceLG: CGFloat = 12
    static let spaceXL: CGFloat = 16
    static let spaceXXL: CGFloat = 24

    // MARK: Sizes

    static let buttonHeight: CGFloat = 44
    static let iconButtonSize: CGFloat = 32

    // MARK: Fonts

    /// Monospaced caps labels: badges, statuses, times, section titles.
    static let labelFont = Font.system(.caption2, design: .monospaced).weight(.medium)
    static let labelKerning: CGFloat = 0.6

    // MARK: Neutrals (brand/tokens.css)

    @usableFromInline static let background = dynamic(light: 0xFFFFFF, dark: 0x0A0A0A)
    @usableFromInline static let surface = dynamic(light: 0xFAFAFA, dark: 0x111111)
    @usableFromInline static let surface2 = dynamic(light: 0xF4F4F5, dark: 0x171717)
    static let border = dynamic(light: 0xE5E5E5, dark: 0x262626)
    static let borderStrong = dynamic(light: 0xD4D4D4, dark: 0x3D3D3D)
    @usableFromInline static let text = dynamic(light: 0x0A0A0A, dark: 0xEDEDED)
    @usableFromInline static let muted = dynamic(light: 0x6B6B6B, dark: 0xA1A1A1)

    // MARK: Status colors

    static let statusOpen = dynamic(light: 0x15803D, dark: 0x4ADE80)
    static let statusPending = dynamic(light: 0xA16207, dark: 0xFBBF24)
    static let statusError = dynamic(light: 0xDC2626, dark: 0xF87171)

    /// Behind the carousel.
    static let scrim = Color.black.opacity(0.5)

    static let lightBackground = AnswelRGB(hex: 0xFFFFFF)
    static let darkBackground = AnswelRGB(hex: 0x0A0A0A)
    static let lightText = AnswelRGB(hex: 0x0A0A0A)
    static let darkText = AnswelRGB(hex: 0xEDEDED)

    private static func dynamic(light: UInt32, dark: UInt32) -> Color {
        Color(UIColor { traits in
            AnswelRGB(hex: traits.userInterfaceStyle == .dark ? dark : light).uiColor
        })
    }
}

// MARK: - Contrast

/// An sRGB color with channels from 0 to 1, for the contrast rules.
struct AnswelRGB: Equatable {
    var red: Double
    var green: Double
    var blue: Double

    static let white = AnswelRGB(hex: 0xFFFFFF)
    static let nearBlack = AnswelRGB(hex: 0x0A0A0A)
    static let black = AnswelRGB(hex: 0x000000)

    init(red: Double, green: Double, blue: Double) {
        self.red = min(max(red, 0), 1)
        self.green = min(max(green, 0), 1)
        self.blue = min(max(blue, 0), 1)
    }

    init(hex: UInt32) {
        self.init(
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255
        )
    }

    /// "#792cd4" or "792cd4"; nil for anything else.
    init?(hexString: String) {
        var string = hexString.trimmingCharacters(in: .whitespaces)
        if string.hasPrefix("#") {
            string.removeFirst()
        }
        guard string.count == 6, let value = UInt32(string, radix: 16) else {
            return nil
        }
        self.init(hex: value)
    }

    /// nil when UIKit cannot give the color's RGB channels (pattern colors).
    init?(_ color: UIColor) {
        var red: CGFloat = 0
        var green: CGFloat = 0
        var blue: CGFloat = 0
        var alpha: CGFloat = 0
        guard color.getRed(&red, green: &green, blue: &blue, alpha: &alpha) else {
            return nil
        }
        self.init(red: Double(red), green: Double(green), blue: Double(blue))
    }

    var uiColor: UIColor {
        UIColor(red: CGFloat(red), green: CGFloat(green), blue: CGFloat(blue), alpha: 1)
    }

    /// WCAG relative luminance.
    var luminance: Double {
        func channel(_ value: Double) -> Double {
            value <= 0.03928 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue)
    }

    /// WCAG contrast ratio, from 1 to 21.
    func contrast(with other: AnswelRGB) -> Double {
        let lighter = max(luminance, other.luminance)
        let darker = min(luminance, other.luminance)
        return (lighter + 0.05) / (darker + 0.05)
    }

    /// Linear mix towards `other` (0 gives self, 1 gives other).
    func mixed(with other: AnswelRGB, amount: Double) -> AnswelRGB {
        AnswelRGB(
            red: red + (other.red - red) * amount,
            green: green + (other.green - green) * amount,
            blue: blue + (other.blue - blue) * amount
        )
    }
}

/// The colors drawn from the client's color, with the same rules as the widget.
struct AnswelBrandColors: Equatable {
    /// Buttons, launcher, visitor bubbles: the client color, or the text color when the client
    /// color is too close to the background (contrast under 1.6, a graphite in dark mode).
    let fill: AnswelRGB
    /// Text and icons on `fill`: white or #0a0a0a, whichever contrasts more.
    let onFill: AnswelRGB
    /// Text in the client color on the background (AI badge, links): `fill` darkened (light)
    /// or lightened (dark) until 4.5:1.
    let accent: AnswelRGB

    static let minFillContrast = 1.6
    static let minTextContrast = 4.5

    init(primary: AnswelRGB?, background: AnswelRGB, text: AnswelRGB, isDark: Bool) {
        let candidate = primary ?? text
        let fill = candidate.contrast(with: background) < Self.minFillContrast ? text : candidate
        let onFill = fill.contrast(with: .white) >= fill.contrast(with: .nearBlack) ? AnswelRGB.white : AnswelRGB.nearBlack
        let target = isDark ? AnswelRGB.white : AnswelRGB.black
        var accent = fill
        var amount = 0.0
        while accent.contrast(with: background) < Self.minTextContrast && amount < 1 {
            amount = min(1, amount + 0.05)
            accent = fill.mixed(with: target, amount: amount)
        }
        self.fill = fill
        self.onFill = onFill
        self.accent = accent
    }
}

extension AnswelTheme {
    /// Fill of buttons and of the launcher.
    var brandFill: Color { brandColor { $0.fill } }
    /// Text and icons on `brandFill`.
    var onBrandFill: Color { brandColor { $0.onFill } }
    /// The client color as text on the background.
    var brandAccent: Color { brandColor { $0.accent } }

    /// Resolved for the light or dark mode of the screen, against the theme's own background.
    private func brandColor(_ pick: @escaping (AnswelBrandColors) -> AnswelRGB) -> Color {
        let primary = UIColor(primaryColor)
        let background = UIColor(backgroundColor)
        let text = UIColor(textColor)
        return Color(UIColor { traits in
            let isDark = traits.userInterfaceStyle == .dark
            let brand = AnswelBrandColors(
                primary: AnswelRGB(primary.resolvedColor(with: traits)),
                background: AnswelRGB(background.resolvedColor(with: traits))
                    ?? (isDark ? AnswelTokens.darkBackground : AnswelTokens.lightBackground),
                text: AnswelRGB(text.resolvedColor(with: traits))
                    ?? (isDark ? AnswelTokens.darkText : AnswelTokens.lightText),
                isDark: isDark
            )
            return pick(brand).uiColor
        })
    }
}

// MARK: - Shapes

/// A rounded rectangle whose radius never exceeds half its height or width,
/// so that `AnswelTokens.radiusPill` gives a pill whatever the size.
struct AnswelRoundedShape: Shape {
    var radius: CGFloat

    func path(in rect: CGRect) -> Path {
        let clamped = max(0, min(radius, rect.width / 2, rect.height / 2))
        return Path(roundedRect: rect, cornerRadius: clamped, style: .continuous)
    }
}

/// A message bubble: rounded corners, and a smaller corner at the bottom on its author's side.
struct AnswelBubbleShape: Shape {
    var radius: CGFloat
    var tailRadius: CGFloat = AnswelTokens.radiusBubbleTail
    /// True for the visitor's bubbles (tail at the bottom right).
    var tailOnTrailingSide: Bool

    func path(in rect: CGRect) -> Path {
        let limit = min(rect.width, rect.height) / 2
        let corner = max(0, min(radius, limit))
        let tail = max(0, min(tailRadius, limit))
        let bottomRight = tailOnTrailingSide ? tail : corner
        let bottomLeft = tailOnTrailingSide ? corner : tail

        var path = Path()
        path.move(to: CGPoint(x: rect.minX + corner, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - corner, y: rect.minY))
        path.addArc(
            center: CGPoint(x: rect.maxX - corner, y: rect.minY + corner),
            radius: corner, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false
        )
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - bottomRight))
        path.addArc(
            center: CGPoint(x: rect.maxX - bottomRight, y: rect.maxY - bottomRight),
            radius: bottomRight, startAngle: .degrees(0), endAngle: .degrees(90), clockwise: false
        )
        path.addLine(to: CGPoint(x: rect.minX + bottomLeft, y: rect.maxY))
        path.addArc(
            center: CGPoint(x: rect.minX + bottomLeft, y: rect.maxY - bottomLeft),
            radius: bottomLeft, startAngle: .degrees(90), endAngle: .degrees(180), clockwise: false
        )
        path.addLine(to: CGPoint(x: rect.minX, y: rect.minY + corner))
        path.addArc(
            center: CGPoint(x: rect.minX + corner, y: rect.minY + corner),
            radius: corner, startAngle: .degrees(180), endAngle: .degrees(270), clockwise: false
        )
        path.closeSubpath()
        return path
    }
}

// MARK: - Building blocks

/// Monospaced caps label, tinted with `color` (statuses, AI badge).
struct AnswelBadge: View {
    let text: String
    var color: Color = AnswelTokens.muted
    var showsDot = false

    var body: some View {
        HStack(spacing: AnswelTokens.spaceXS) {
            if showsDot {
                Circle()
                    .fill(color)
                    .frame(width: 6, height: 6)
            }
            Text(text.uppercased())
                .font(AnswelTokens.labelFont)
                .kerning(AnswelTokens.labelKerning)
                .foregroundColor(color)
                .lineLimit(1)
        }
        .padding(.horizontal, AnswelTokens.spaceSM)
        .padding(.vertical, 2)
        .background(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusBadge)
                .fill(color.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: AnswelTokens.radiusBadge)
                .stroke(color.opacity(0.35), lineWidth: 1)
        )
    }
}

/// Monospaced caps text without a frame: times, section titles.
struct AnswelLabel: View {
    let text: String
    var color: Color = AnswelTokens.muted

    var body: some View {
        Text(text.uppercased())
            .font(AnswelTokens.labelFont)
            .kerning(AnswelTokens.labelKerning)
            .foregroundColor(color)
            .lineLimit(1)
    }
}

/// Full-width pill button filled with the client color.
struct AnswelPillButton: View {
    let title: String
    var isLoading = false
    let action: () -> Void

    var body: some View {
        let theme = Answel.theme
        Button(action: action) {
            HStack(spacing: AnswelTokens.spaceMD) {
                if isLoading {
                    ProgressView().tint(theme.onBrandFill)
                }
                Text(title)
                    .font(theme.bodyFont.weight(.semibold))
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity, minHeight: AnswelTokens.buttonHeight)
            .padding(.horizontal, AnswelTokens.spaceXL)
            .foregroundColor(theme.onBrandFill)
            .background(theme.brandFill)
            .clipShape(AnswelRoundedShape(radius: theme.buttonRadius))
        }
    }
}

/// The workspace logo, when it set one.
struct AnswelLogoTile: View {
    var size: CGFloat = 24

    var body: some View {
        if let url = Answel.logoURL {
            AsyncImage(url: url) { image in
                image
                    .resizable()
                    .scaledToFit()
            } placeholder: {
                AnswelTokens.surface2
            }
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: AnswelTokens.radiusBadge))
            .accessibilityHidden(true)
        }
    }
}

/// Title of the answel screens: the workspace logo, then the screen title.
struct AnswelHeaderTitle: ToolbarContent {
    let title: String

    var body: some ToolbarContent {
        ToolbarItem(placement: .principal) {
            HStack(spacing: AnswelTokens.spaceMD) {
                AnswelLogoTile()
                Text(title)
                    .font(.headline)
                    .foregroundColor(Answel.theme.textColor)
                    .lineLimit(1)
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
        }
    }
}

/// Status color of a ticket.
@MainActor
func answelTicketStatusColor(_ status: String) -> Color {
    switch status {
    case "resolved": return AnswelTokens.statusOpen
    case "waiting_on_customer": return AnswelTokens.statusPending
    case "in_progress": return Answel.theme.brandAccent
    default: return AnswelTokens.muted
    }
}

import SwiftUI

enum Theme {
    static let accent = Color(red: 0.15, green: 0.62, blue: 0.54)

    static let colorRegular = Color(red: 0.20, green: 0.62, blue: 0.42)
    static let tintRegular = Color(red: 0.90, green: 0.96, blue: 0.92)

    static let colorReview = Color(red: 0.85, green: 0.63, blue: 0.15)
    static let tintReview = Color(red: 1.00, green: 0.96, blue: 0.85)

    static let colorTrial = Color(red: 0.22, green: 0.56, blue: 0.87)
    static let tintTrial = Color(red: 0.90, green: 0.95, blue: 1.00)

    static let doneBackground = Color(uiColor: .systemGray5)
    static let doneText = Color(uiColor: .tertiaryLabel)

    static let pageBackground = Color(uiColor: .systemGroupedBackground)
    static let cardBackground = Color(uiColor: .secondarySystemGroupedBackground)
    static let subtleBackground = Color(uiColor: .tertiarySystemFill)
    static let separator = Color(uiColor: .separator)
}

extension View {
    /// 统一的白色圆角卡片外观
    func cardStyle(padding: CGFloat = 14) -> some View {
        self
            .padding(padding)
            .background(Theme.cardBackground)
            .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
            .shadow(color: Color.black.opacity(0.04), radius: 6, y: 2)
    }
}

enum Money {
    static func text(_ value: Double) -> String {
        let formatter = NumberFormatter()
        formatter.numberStyle = .decimal
        formatter.maximumFractionDigits = value.truncatingRemainder(dividingBy: 1) == 0 ? 0 : 2
        formatter.minimumFractionDigits = 0
        let number = formatter.string(from: NSNumber(value: value)) ?? "0"
        return "¥\(number)"
    }
}

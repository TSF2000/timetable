import Foundation
import SwiftData

@Model
final class Payment {
    var id: UUID = UUID()
    var kindRaw: String = PaymentKind.single.rawValue
    var amount: Double = 0
    /// 套餐总课时（单次课为 0）
    var lessonCount: Int = 0
    /// 套餐剩余课时
    var remainingLessons: Int = 0
    var date: Date = Date()
    var note: String = ""
    var student: Student?

    init(
        id: UUID = UUID(),
        kind: PaymentKind,
        amount: Double,
        lessonCount: Int = 0,
        date: Date = Date(),
        note: String = "",
        student: Student? = nil
    ) {
        self.id = id
        self.kindRaw = kind.rawValue
        self.amount = amount
        self.date = date
        self.note = note
        self.student = student
        self.lessonCount = kind == .package ? lessonCount : 0
        self.remainingLessons = kind == .package ? lessonCount : 0
    }
}

extension Payment {
    var kind: PaymentKind {
        get { PaymentKind(rawValue: kindRaw) ?? .single }
        set { kindRaw = newValue.rawValue }
    }

    var usedLessons: Int {
        max(0, lessonCount - remainingLessons)
    }

    var detailText: String {
        switch kind {
        case .package:
            return "套餐 \(lessonCount) 节 · 剩余 \(remainingLessons) 节"
        case .single:
            return "单次课收款"
        }
    }
}

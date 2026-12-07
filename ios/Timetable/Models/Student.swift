import Foundation
import SwiftData

@Model
final class Student {
    var id: UUID = UUID()
    var name: String = ""
    var stageRaw: String = Stage.junior1.rawValue
    var note: String = ""
    var pricePerLesson: Double = 0
    var paymentMethod: String = "微信"
    var createdAt: Date = Date()

    @Relationship(deleteRule: .cascade, inverse: \Payment.student)
    var payments: [Payment] = []

    @Relationship(deleteRule: .cascade, inverse: \Participant.student)
    var participations: [Participant] = []

    init(
        id: UUID = UUID(),
        name: String,
        stage: Stage = .junior1,
        note: String = "",
        pricePerLesson: Double = 0,
        paymentMethod: String = "微信",
        createdAt: Date = Date()
    ) {
        self.id = id
        self.name = name
        self.stageRaw = stage.rawValue
        self.note = note
        self.pricePerLesson = pricePerLesson
        self.paymentMethod = paymentMethod
        self.createdAt = createdAt
    }
}

extension Student {
    var stage: Stage {
        get { Stage(rawValue: stageRaw) ?? .junior1 }
        set { stageRaw = newValue.rawValue }
    }

    /// 该学生参与的所有课程（按开始时间倒序）
    var allLessons: [Lesson] {
        participations
            .compactMap { $0.lesson }
            .sorted { $0.startDate > $1.startDate }
    }

    var completedLessonList: [Lesson] {
        allLessons.filter { $0.isCompleted }
    }

    /// 累计已上节数
    var completedCount: Int {
        completedLessonList.count
    }

    /// 套餐剩余课时
    var packageRemaining: Int {
        payments
            .filter { $0.kind == .package }
            .reduce(0) { $0 + $1.remainingLessons }
    }

    /// 累计收款
    var totalReceived: Double {
        payments.reduce(0) { $0 + $1.amount }
    }

    /// 已上课程按单价应缴金额
    var totalDue: Double {
        Double(completedCount) * pricePerLesson
    }

    /// 欠费（应缴 - 已收，不小于 0）
    var outstanding: Double {
        max(0, totalDue - totalReceived)
    }

    var sortedPayments: [Payment] {
        payments.sorted { $0.date > $1.date }
    }

    func completedCount(kind: LessonKind) -> Int {
        completedLessonList.filter { $0.kind == kind }.count
    }
}

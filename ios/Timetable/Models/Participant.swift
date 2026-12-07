import Foundation
import SwiftData

/// 课程与学生的参与关系。
/// 班课同一节课会为每个学生生成一条记录，已上完时各自扣减 1 节课时。
@Model
final class Participant {
    var id: UUID = UUID()
    var order: Int = 0
    /// 已上完时消耗的套餐收款记录 ID（用于撤销时恢复）
    var consumedPaymentID: UUID?

    var lesson: Lesson?
    var student: Student?

    init(id: UUID = UUID(), student: Student?, lesson: Lesson?, order: Int = 0) {
        self.id = id
        self.student = student
        self.lesson = lesson
        self.order = order
    }
}

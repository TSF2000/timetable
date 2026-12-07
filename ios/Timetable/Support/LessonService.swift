import Foundation
import SwiftData

@MainActor
enum LessonService {

    /// 新建一节课（自动写入参与关系）
    @discardableResult
    static func createLesson(
        context: ModelContext,
        students: [Student],
        kind: LessonKind,
        subject: Subject,
        stage: Stage,
        format: LessonFormat,
        classKind: ClassKind,
        start: Date,
        end: Date,
        reminderEnabled: Bool,
        reminderMinutes: Int,
        seriesID: UUID?,
        isCompleted: Bool = false
    ) -> Lesson {
        let lesson = Lesson(
            kind: kind,
            subject: subject,
            stage: stage,
            format: format,
            classKind: classKind,
            startDate: start,
            endDate: end,
            isCompleted: isCompleted,
            reminderEnabled: reminderEnabled,
            reminderMinutes: reminderMinutes,
            seriesID: seriesID
        )
        context.insert(lesson)
        addParticipants(to: lesson, students: students, context: context, consumeIfCompleted: true)
        NotificationManager.shared.schedule(for: lesson)
        return lesson
    }

    private static func addParticipants(
        to lesson: Lesson,
        students: [Student],
        context: ModelContext,
        consumeIfCompleted: Bool
    ) {
        for (index, student) in students.enumerated() {
            let participant = Participant(student: student, lesson: lesson, order: index)
            context.insert(participant)
            if consumeIfCompleted && lesson.isCompleted {
                participant.consumedPaymentID = consumePackageLesson(for: student)
            }
        }
    }

    /// 重新同步一节课的学生名单，保留已扣课时信息
    static func syncParticipants(
        lesson: Lesson,
        students: [Student],
        context: ModelContext
    ) {
        var existing: [UUID: Participant] = [:]
        for participant in lesson.participants {
            if let studentID = participant.student?.id {
                existing[studentID] = participant
            }
        }

        let newIDs = Set(students.map { $0.id })
        for (studentID, participant) in existing where !newIDs.contains(studentID) {
            restorePackageLesson(for: participant)
            context.delete(participant)
        }

        for (index, student) in students.enumerated() {
            if let participant = existing[student.id] {
                participant.order = index
            } else {
                let participant = Participant(student: student, lesson: lesson, order: index)
                context.insert(participant)
                if lesson.isCompleted {
                    participant.consumedPaymentID = consumePackageLesson(for: student)
                }
            }
        }
    }

    /// 标记已上/未上：每个学生各自扣减或恢复 1 节课时
    static func setCompleted(_ lesson: Lesson, completed: Bool, context: ModelContext) {
        guard lesson.isCompleted != completed else { return }
        lesson.isCompleted = completed
        for participant in lesson.participants {
            guard let student = participant.student else { continue }
            if completed {
                if participant.consumedPaymentID == nil {
                    participant.consumedPaymentID = consumePackageLesson(for: student)
                }
            } else {
                restorePackageLesson(for: participant)
            }
        }
        if completed {
            NotificationManager.shared.cancel(ids: [lesson.id])
        } else {
            NotificationManager.shared.schedule(for: lesson)
        }
    }

    /// 从最早的可用套餐中扣 1 节，返回套餐记录 ID
    @discardableResult
    private static func consumePackageLesson(for student: Student) -> UUID? {
        let package = student.payments
            .filter { $0.kind == .package && $0.remainingLessons > 0 }
            .sorted { $0.date < $1.date }
            .first
        guard let package else { return nil }
        package.remainingLessons = max(0, package.remainingLessons - 1)
        return package.id
    }

    private static func restorePackageLesson(for participant: Participant) {
        guard let paymentID = participant.consumedPaymentID,
              let student = participant.student else { return }
        if let payment = student.payments.first(where: { $0.id == paymentID }) {
            payment.remainingLessons = min(payment.lessonCount, payment.remainingLessons + 1)
        }
        participant.consumedPaymentID = nil
    }

    static func delete(_ lessons: [Lesson], context: ModelContext) {
        guard !lessons.isEmpty else { return }
        NotificationManager.shared.cancel(ids: lessons.map { $0.id })
        for lesson in lessons {
            // 删除已上的课程时，归还已扣的套餐课时
            for participant in lesson.participants {
                restorePackageLesson(for: participant)
            }
            context.delete(lesson)
        }
    }

    /// 删除一整个重复系列中，从某天开始及之后的课程
    static func deleteFuture(of lesson: Lesson, allLessons: [Lesson], context: ModelContext) {
        guard let seriesID = lesson.seriesID else {
            delete([lesson], context: context)
            return
        }
        let day = DateHelp.startOfDay(lesson.startDate)
        let targets = allLessons.filter {
            $0.seriesID == seriesID && DateHelp.startOfDay($0.startDate) >= day
        }
        delete(targets, context: context)
    }
}

import Foundation
import SwiftData
import SwiftUI

@Model
final class Lesson {
    var id: UUID = UUID()
    var kindRaw: String = LessonKind.regular.rawValue
    var subjectRaw: String = Subject.vocabulary.rawValue
    var stageRaw: String = Stage.junior1.rawValue
    var formatRaw: String = LessonFormat.offline.rawValue
    var classKindRaw: String = ClassKind.oneOnOne.rawValue
    var startDate: Date = Date()
    var endDate: Date = Date()
    var isCompleted: Bool = false
    var reminderEnabled: Bool = true
    var reminderMinutes: Int = 15
    var seriesID: UUID?
    var createdAt: Date = Date()

    @Relationship(deleteRule: .cascade, inverse: \Participant.lesson)
    var participants: [Participant] = []

    init(
        id: UUID = UUID(),
        kind: LessonKind = .regular,
        subject: Subject = .vocabulary,
        stage: Stage = .junior1,
        format: LessonFormat = .offline,
        classKind: ClassKind = .oneOnOne,
        startDate: Date,
        endDate: Date,
        isCompleted: Bool = false,
        reminderEnabled: Bool = true,
        reminderMinutes: Int = 15,
        seriesID: UUID? = nil,
        createdAt: Date = Date()
    ) {
        self.id = id
        self.kindRaw = kind.rawValue
        self.subjectRaw = subject.rawValue
        self.stageRaw = stage.rawValue
        self.formatRaw = format.rawValue
        self.classKindRaw = classKind.rawValue
        self.startDate = startDate
        self.endDate = endDate
        self.isCompleted = isCompleted
        self.reminderEnabled = reminderEnabled
        self.reminderMinutes = reminderMinutes
        self.seriesID = seriesID
        self.createdAt = createdAt
    }
}

extension Lesson {
    var kind: LessonKind {
        get { LessonKind(rawValue: kindRaw) ?? .regular }
        set { kindRaw = newValue.rawValue }
    }

    var subject: Subject {
        get { Subject(rawValue: subjectRaw) ?? .vocabulary }
        set { subjectRaw = newValue.rawValue }
    }

    var stage: Stage {
        get { Stage(rawValue: stageRaw) ?? .junior1 }
        set { stageRaw = newValue.rawValue }
    }

    var format: LessonFormat {
        get { LessonFormat(rawValue: formatRaw) ?? .offline }
        set { formatRaw = newValue.rawValue }
    }

    var classKind: ClassKind {
        get { ClassKind(rawValue: classKindRaw) ?? .oneOnOne }
        set { classKindRaw = newValue.rawValue }
    }

    var isGroup: Bool { classKind == .group }

    var isSeries: Bool { seriesID != nil }

    var orderedStudents: [Student] {
        participants
            .sorted { $0.order < $1.order }
            .compactMap { $0.student }
    }

    /// 卡片上的学生摘要，例如「张三、李四 +2」
    var studentSummary: String {
        let names = orderedStudents.map { $0.name }.filter { !$0.isEmpty }
        guard !names.isEmpty else { return "未选学生" }
        if names.count <= 2 {
            return names.joined(separator: "、")
        }
        return names.prefix(2).joined(separator: "、") + " +\(names.count - 2)"
    }

    var studentNames: String {
        orderedStudents.map { $0.name }.joined(separator: "、")
    }

    var timeText: String {
        DateHelp.timeRange(start: startDate, end: endDate)
    }

    var kindDotColor: Color {
        isCompleted ? Theme.doneText : kind.color
    }
}

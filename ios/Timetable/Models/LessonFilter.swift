import Foundation

/// 课表与统计共用的组合筛选条件
struct LessonFilter: Equatable {
    var stageRaw: String?
    var subjectRaw: String?
    var kindRaw: String?
    var formatRaw: String?
    var classKindRaw: String?
    var studentID: UUID?

    var activeCount: Int {
        var count = 0
        if stageRaw != nil { count += 1 }
        if subjectRaw != nil { count += 1 }
        if kindRaw != nil { count += 1 }
        if formatRaw != nil { count += 1 }
        if classKindRaw != nil { count += 1 }
        if studentID != nil { count += 1 }
        return count
    }

    var isEmpty: Bool { activeCount == 0 }

    var chips: [String] {
        var result: [String] = []
        if let stageRaw, let stage = Stage(rawValue: stageRaw) { result.append(stage.title) }
        if let subjectRaw, let subject = Subject(rawValue: subjectRaw) { result.append(subject.title) }
        if let kindRaw, let kind = LessonKind(rawValue: kindRaw) { result.append(kind.title) }
        if let formatRaw, let format = LessonFormat(rawValue: formatRaw) { result.append(format.title) }
        if let classKindRaw, let classKind = ClassKind(rawValue: classKindRaw) { result.append(classKind.title) }
        if studentID != nil { result.append("指定学生") }
        return result
    }

    mutating func reset() {
        self = LessonFilter()
    }

    func matches(_ lesson: Lesson) -> Bool {
        if let stageRaw, lesson.stageRaw != stageRaw { return false }
        if let subjectRaw, lesson.subjectRaw != subjectRaw { return false }
        if let kindRaw, lesson.kindRaw != kindRaw { return false }
        if let formatRaw, lesson.formatRaw != formatRaw { return false }
        if let classKindRaw, lesson.classKindRaw != classKindRaw { return false }
        if let studentID {
            guard lesson.participants.contains(where: { $0.student?.id == studentID }) else { return false }
        }
        return true
    }
}

import Foundation
import SwiftData
import SwiftUI
import UniformTypeIdentifiers

// MARK: - 备份数据结构

struct BackupFile: Codable {
    var version: Int = 1
    var exportedAt: Date = Date()
    var students: [StudentDTO] = []
    var lessons: [LessonDTO] = []
    var payments: [PaymentDTO] = []
}

struct StudentDTO: Codable {
    var id: UUID
    var name: String
    var stage: String
    var note: String
    var pricePerLesson: Double
    var paymentMethod: String
    var createdAt: Date
}

struct ParticipantDTO: Codable {
    var studentID: UUID
    var order: Int
    var consumedPaymentID: UUID?
}

struct LessonDTO: Codable {
    var id: UUID
    var kind: String
    var subject: String
    var stage: String
    var format: String
    var classKind: String
    var startDate: Date
    var endDate: Date
    var isCompleted: Bool
    var reminderEnabled: Bool
    var reminderMinutes: Int
    var seriesID: UUID?
    var createdAt: Date
    var participants: [ParticipantDTO]
}

struct PaymentDTO: Codable {
    var id: UUID
    var studentID: UUID
    var kind: String
    var amount: Double
    var lessonCount: Int
    var remainingLessons: Int
    var date: Date
    var note: String
}

// MARK: - 导入导出

enum BackupManager {
    static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        return encoder
    }()

    static let decoder: JSONDecoder = {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        return decoder
    }()

    static func exportData(context: ModelContext) throws -> Data {
        let students = try context.fetch(FetchDescriptor<Student>())
        let lessons = try context.fetch(FetchDescriptor<Lesson>())
        let payments = try context.fetch(FetchDescriptor<Payment>())

        let file = BackupFile(
            students: students.map { student in
                StudentDTO(
                    id: student.id,
                    name: student.name,
                    stage: student.stageRaw,
                    note: student.note,
                    pricePerLesson: student.pricePerLesson,
                    paymentMethod: student.paymentMethod,
                    createdAt: student.createdAt
                )
            },
            lessons: lessons.map { lesson in
                LessonDTO(
                    id: lesson.id,
                    kind: lesson.kindRaw,
                    subject: lesson.subjectRaw,
                    stage: lesson.stageRaw,
                    format: lesson.formatRaw,
                    classKind: lesson.classKindRaw,
                    startDate: lesson.startDate,
                    endDate: lesson.endDate,
                    isCompleted: lesson.isCompleted,
                    reminderEnabled: lesson.reminderEnabled,
                    reminderMinutes: lesson.reminderMinutes,
                    seriesID: lesson.seriesID,
                    createdAt: lesson.createdAt,
                    participants: lesson.participants.map { participant in
                        ParticipantDTO(
                            studentID: participant.student?.id ?? UUID(),
                            order: participant.order,
                            consumedPaymentID: participant.consumedPaymentID
                        )
                    }
                )
            },
            payments: payments.compactMap { payment in
                guard let studentID = payment.student?.id else { return nil }
                return PaymentDTO(
                    id: payment.id,
                    studentID: studentID,
                    kind: payment.kindRaw,
                    amount: payment.amount,
                    lessonCount: payment.lessonCount,
                    remainingLessons: payment.remainingLessons,
                    date: payment.date,
                    note: payment.note
                )
            }
        )

        return try encoder.encode(file)
    }

    /// 覆盖式导入：清空现有数据后写入备份内容
    static func importData(_ data: Data, context: ModelContext) throws {
        let file = try decoder.decode(BackupFile.self, from: data)

        try context.delete(model: Participant.self)
        try context.delete(model: Lesson.self)
        try context.delete(model: Payment.self)
        try context.delete(model: Student.self)
        try context.save()

        var studentMap: [UUID: Student] = [:]
        for dto in file.students {
            let student = Student(
                id: dto.id,
                name: dto.name,
                stage: Stage(rawValue: dto.stage) ?? .junior1,
                note: dto.note,
                pricePerLesson: dto.pricePerLesson,
                paymentMethod: dto.paymentMethod,
                createdAt: dto.createdAt
            )
            context.insert(student)
            studentMap[dto.id] = student
        }

        for dto in file.payments {
            guard let student = studentMap[dto.studentID] else { continue }
            let payment = Payment(
                id: dto.id,
                kind: PaymentKind(rawValue: dto.kind) ?? .single,
                amount: dto.amount,
                lessonCount: dto.lessonCount,
                date: dto.date,
                note: dto.note,
                student: student
            )
            payment.remainingLessons = dto.remainingLessons
            context.insert(payment)
        }

        for dto in file.lessons {
            let lesson = Lesson(
                id: dto.id,
                kind: LessonKind(rawValue: dto.kind) ?? .regular,
                subject: Subject(rawValue: dto.subject) ?? .vocabulary,
                stage: Stage(rawValue: dto.stage) ?? .junior1,
                format: LessonFormat(rawValue: dto.format) ?? .offline,
                classKind: ClassKind(rawValue: dto.classKind) ?? .oneOnOne,
                startDate: dto.startDate,
                endDate: dto.endDate,
                isCompleted: dto.isCompleted,
                reminderEnabled: dto.reminderEnabled,
                reminderMinutes: dto.reminderMinutes,
                seriesID: dto.seriesID,
                createdAt: dto.createdAt
            )
            context.insert(lesson)
            for item in dto.participants.sorted(by: { $0.order < $1.order }) {
                guard let student = studentMap[item.studentID] else { continue }
                let participant = Participant(student: student, lesson: lesson, order: item.order)
                participant.consumedPaymentID = item.consumedPaymentID
                context.insert(participant)
            }
        }

        try context.save()
    }
}

// MARK: - 文件导出文档

struct BackupDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }

    var data: Data

    init(data: Data) {
        self.data = data
    }

    init(configuration: ReadConfiguration) throws {
        data = configuration.file.regularFileContents ?? Data()
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

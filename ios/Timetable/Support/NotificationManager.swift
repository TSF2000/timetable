import Foundation
import UserNotifications

@MainActor
final class NotificationManager {
    static let shared = NotificationManager()

    private let center = UNUserNotificationCenter.current()

    private init() {}

    func requestAuthorizationIfNeeded() async {
        let settings = await center.notificationSettings()
        guard settings.authorizationStatus == .notDetermined else { return }
        _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
    }

    func schedule(for lesson: Lesson) {
        let identifier = lesson.id.uuidString
        center.removePendingNotificationRequests(withIdentifiers: [identifier])
        center.removeDeliveredNotifications(withIdentifiers: [identifier])

        guard lesson.reminderEnabled, !lesson.isCompleted, lesson.startDate > Date() else { return }

        let fireDate = lesson.startDate.addingTimeInterval(-Double(max(0, lesson.reminderMinutes)) * 60)
        guard fireDate > Date() else { return }

        let content = UNMutableNotificationContent()
        content.title = "上课提醒 · \(lesson.kind.title)"
        let extra = lesson.isGroup ? "班课" : lesson.format.title
        content.body = "\(lesson.studentSummary)  \(lesson.timeText) · \(lesson.subject.title) · \(extra)"
        content.sound = .default

        var components = Calendar.current.dateComponents([.year, .month, .day, .hour, .minute], from: fireDate)
        components.second = 0
        let trigger = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
        center.add(UNNotificationRequest(identifier: identifier, content: content, trigger: trigger))
    }

    func cancel(ids: [UUID]) {
        let identifiers = ids.map { $0.uuidString }
        center.removePendingNotificationRequests(withIdentifiers: identifiers)
        center.removeDeliveredNotifications(withIdentifiers: identifiers)
    }

    func cancelAll() {
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
    }

    func reschedule(_ lessons: [Lesson]) {
        for lesson in lessons {
            schedule(for: lesson)
        }
    }
}

import SwiftUI
import SwiftData

@main
struct TimetableApp: App {
    private let container: ModelContainer

    init() {
        let schema = Schema([
            Student.self,
            Lesson.self,
            Participant.self,
            Payment.self
        ])
        let configuration = ModelConfiguration(schema: schema, isStoredInMemoryOnly: false)
        do {
            container = try ModelContainer(for: schema, configurations: [configuration])
        } catch {
            fatalError("无法创建本地数据库: \(error)")
        }
    }

    var body: some Scene {
        WindowGroup {
            RootTabView()
        }
        .modelContainer(container)
    }
}

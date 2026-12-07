import SwiftUI

struct RootTabView: View {
    var body: some View {
        TabView {
            ScheduleView()
                .tabItem { Label("课表", systemImage: "calendar") }

            StudentListView()
                .tabItem { Label("学生", systemImage: "person.2") }

            StatsView()
                .tabItem { Label("统计/收款", systemImage: "chart.bar") }
        }
        .tint(Theme.accent)
    }
}

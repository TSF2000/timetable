import SwiftUI
import SwiftData

struct ScheduleView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Lesson.startDate) private var lessons: [Lesson]

    @State private var containerWidth: CGFloat = 0
    @State private var weekStart: Date = DateHelp.weekStart(containing: Date())
    @State private var statsMode: StatsMode = .pending
    @State private var filter = LessonFilter()
    @State private var showFilter = false
    @State private var editorTarget: EditorTarget?
    @State private var pendingDelete: Lesson?

    enum StatsMode: String, CaseIterable, Identifiable {
        case pending
        case completed

        var id: String { rawValue }

        var title: String {
            switch self {
            case .pending: return "待上课"
            case .completed: return "已上课"
            }
        }
    }

    enum DeleteScope {
        case single
        case all
    }

    struct EditorTarget: Identifiable {
        let id = UUID()
        let lesson: Lesson?
        let date: Date
    }

    private var weekEnd: Date { DateHelp.addDays(weekStart, 7) }
    private var weekDays: [Date] { DateHelp.weekDays(from: weekStart) }

    private var weekLessons: [Lesson] {
        lessons.filter { $0.startDate >= weekStart && $0.startDate < weekEnd && filter.matches($0) }
    }

    private var grouped: [Date: [Lesson]] {
        Dictionary(grouping: weekLessons) { DateHelp.startOfDay($0.startDate) }
    }

    private var isCurrentWeek: Bool {
        DateHelp.weekStart(containing: Date()) == weekStart
    }

    private var columnWidth: CGFloat {
        guard containerWidth > 0 else { return 108 }
        let available = containerWidth - 6 * 6
        return max(106, available / 7)
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 12) {
                    statsCard
                    weekBar
                    if !filter.isEmpty { filterBar }
                    weekGrid
                }
                .padding(.horizontal, 12)
                .padding(.top, 6)
                .padding(.bottom, 28)
            }
            .background(Theme.pageBackground)
            .navigationTitle("课表")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showFilter = true
                    } label: {
                        Image(systemName: filter.isEmpty
                              ? "line.3.horizontal.decrease.circle"
                              : "line.3.horizontal.decrease.circle.fill")
                            .overlay(alignment: .topTrailing) {
                                if filter.activeCount > 0 {
                                    Text("\(filter.activeCount)")
                                        .font(.system(size: 9, weight: .bold))
                                        .foregroundStyle(.white)
                                        .frame(minWidth: 13, minHeight: 13)
                                        .background(Circle().fill(Theme.accent))
                                        .offset(x: 6, y: -5)
                                }
                            }
                    }
                }
            }
            .sheet(isPresented: $showFilter) {
                FilterSheet(filter: $filter)
            }
            .sheet(item: $editorTarget) { target in
                LessonEditorView(lesson: target.lesson, initialDate: target.date)
            }
            .confirmationDialog(
                "删除课程",
                isPresented: Binding(
                    get: { pendingDelete != nil },
                    set: { if !$0 { pendingDelete = nil } }
                ),
                titleVisibility: .visible
            ) {
                Button("仅删除此次", role: .destructive) { performDelete(scope: .single) }
                if pendingDelete?.seriesID != nil {
                    Button("删除此后全部", role: .destructive) { performDelete(scope: .all) }
                }
                Button("取消", role: .cancel) { pendingDelete = nil }
            } message: {
                if let lesson = pendingDelete {
                    Text(lesson.isSeries
                         ? "这是一节每周重复的课程，请选择删除范围。"
                         : "\(lesson.studentSummary) · \(lesson.timeText)")
                }
            }
        }
    }

    // MARK: - 顶部统计

    private var statsCard: some View {
        VStack(spacing: 12) {
            HStack {
                HStack(spacing: 2) {
                    ForEach(StatsMode.allCases) { mode in
                        Button {
                            withAnimation(.easeInOut(duration: 0.15)) { statsMode = mode }
                        } label: {
                            Text(mode.title)
                                .font(.footnote.weight(.semibold))
                                .padding(.horizontal, 14)
                                .padding(.vertical, 6)
                                .background(statsMode == mode ? Color(uiColor: .systemBackground) : Color.clear)
                                .foregroundStyle(statsMode == mode ? Color.primary : Color.secondary)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(3)
                .background(Theme.subtleBackground)
                .clipShape(Capsule())

                Spacer()

                Text("共 \(modeTotal) 节")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 0) {
                statCell(.regular)
                statDivider
                statCell(.review)
                statDivider
                statCell(.trial)
            }
        }
        .cardStyle(padding: 12)
    }

    private var statDivider: some View {
        Rectangle()
            .fill(Theme.separator.opacity(0.4))
            .frame(width: 1, height: 30)
    }

    private func statCell(_ kind: LessonKind) -> some View {
        VStack(spacing: 3) {
            Text(kind.title)
                .font(.caption2)
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text("\(count(kind))")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(kind.color)
                Text("节")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func count(_ kind: LessonKind) -> Int {
        weekLessons.filter {
            $0.kind == kind && $0.isCompleted == (statsMode == .completed)
        }.count
    }

    private var modeTotal: Int {
        count(.regular) + count(.review) + count(.trial)
    }

    // MARK: - 周切换

    private var weekBar: some View {
        HStack(spacing: 8) {
            weekArrow("chevron.left") {
                weekStart = DateHelp.addDays(weekStart, -7)
            }

            Button {
                weekStart = DateHelp.weekStart(containing: Date())
            } label: {
                VStack(spacing: 1) {
                    Text(DateHelp.weekRangeText(start: weekStart))
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(.primary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                    Text(isCurrentWeek ? "本周" : "轻点回到本周")
                        .font(.system(size: 10))
                        .foregroundStyle(isCurrentWeek ? Color.secondary : Theme.accent)
                }
                .frame(maxWidth: .infinity)
            }
            .buttonStyle(.plain)

            weekArrow("chevron.right") {
                weekStart = DateHelp.addDays(weekStart, 7)
            }

            Button {
                startNewLesson()
            } label: {
                Label("新增", systemImage: "plus")
                    .font(.footnote.weight(.semibold))
                    .labelStyle(.titleAndIcon)
                    .padding(.horizontal, 10)
                    .padding(.vertical, 7)
                    .background(Theme.accent)
                    .foregroundStyle(.white)
                    .clipShape(Capsule())
            }
            .buttonStyle(.plain)
        }
        .padding(.vertical, 8)
        .padding(.horizontal, 10)
        .background(Theme.cardBackground)
        .clipShape(RoundedRectangle(cornerRadius: 14, style: .continuous))
    }

    private func weekArrow(_ name: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: name)
                .font(.footnote.weight(.semibold))
                .foregroundStyle(.secondary)
                .frame(width: 26, height: 26)
                .background(Theme.subtleBackground)
                .clipShape(Circle())
        }
        .buttonStyle(.plain)
    }

    private var filterBar: some View {
        HStack(spacing: 6) {
            Image(systemName: "line.3.horizontal.decrease.circle.fill")
                .font(.caption)
            Text(filter.chips.joined(separator: " · "))
                .font(.caption)
                .lineLimit(1)
            Spacer(minLength: 4)
            Button("清除") { filter.reset() }
                .font(.caption.weight(.semibold))
        }
        .foregroundStyle(Theme.accent)
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(Theme.accent.opacity(0.10))
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    // MARK: - 周视图

    private var weekGrid: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(alignment: .top, spacing: 6) {
                ForEach(weekDays, id: \.self) { day in
                    DayColumn(
                        day: day,
                        lessons: (grouped[DateHelp.startOfDay(day)] ?? []).sorted { $0.startDate < $1.startDate },
                        width: columnWidth,
                        onSelect: { openEditor($0) },
                        onToggle: { toggleCompletion($0) },
                        onDelete: { pendingDelete = $0 },
                        onAdd: { startNewLesson(on: day) }
                    )
                }
            }
            .padding(.vertical, 2)
        }
        .background(
            GeometryReader { proxy in
                Color.clear
                    .onAppear { containerWidth = proxy.size.width }
                    .onChange(of: proxy.size.width) { _, newValue in
                        containerWidth = newValue
                    }
            }
        )
    }

    // MARK: - 操作

    private func openEditor(_ lesson: Lesson) {
        editorTarget = EditorTarget(lesson: lesson, date: lesson.startDate)
    }

    private func startNewLesson(on day: Date? = nil) {
        let today = DateHelp.startOfDay(Date())
        let preferred = day
            ?? ((today >= weekStart && today < weekEnd) ? today : weekStart)
        editorTarget = EditorTarget(lesson: nil, date: preferred)
    }

    private func toggleCompletion(_ lesson: Lesson) {
        LessonService.setCompleted(lesson, completed: !lesson.isCompleted, context: context)
        try? context.save()
    }

    private func performDelete(scope: DeleteScope) {
        guard let target = pendingDelete else { return }
        switch scope {
        case .single:
            LessonService.delete([target], context: context)
        case .all:
            LessonService.deleteFuture(of: target, allLessons: lessons, context: context)
        }
        pendingDelete = nil
        try? context.save()
    }
}

// MARK: - 单日列

private struct DayColumn: View {
    let day: Date
    let lessons: [Lesson]
    let width: CGFloat
    let onSelect: (Lesson) -> Void
    let onToggle: (Lesson) -> Void
    let onDelete: (Lesson) -> Void
    let onAdd: () -> Void

    private var isToday: Bool { DateHelp.isToday(day) }

    var body: some View {
        VStack(spacing: 6) {
            VStack(spacing: 2) {
                Text(DateHelp.weekdayLabel(day))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(isToday ? Theme.accent : Color.primary)
                Text(DateHelp.numericDate(day))
                    .font(.system(size: 10))
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 5)
            .background(isToday ? Theme.accent.opacity(0.12) : Theme.subtleBackground.opacity(0.6))
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))

            if lessons.isEmpty {
                Text("无课")
                    .font(.system(size: 10))
                    .foregroundStyle(.tertiary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 8)
            } else {
                ForEach(lessons) { lesson in
                    LessonCardView(lesson: lesson)
                        .onTapGesture { onSelect(lesson) }
                        .contextMenu {
                            Button {
                                onToggle(lesson)
                            } label: {
                                Label(lesson.isCompleted ? "标记为未上" : "标记为已上",
                                      systemImage: lesson.isCompleted ? "arrow.uturn.backward" : "checkmark.circle")
                            }
                            Button {
                                onSelect(lesson)
                            } label: {
                                Label("编辑", systemImage: "pencil")
                            }
                            Divider()
                            Button(role: .destructive) {
                                onDelete(lesson)
                            } label: {
                                Label("删除", systemImage: "trash")
                            }
                        }
                }
            }

            Button(action: onAdd) {
                Image(systemName: "plus")
                    .font(.system(size: 10, weight: .bold))
                    .foregroundStyle(.tertiary)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
                    .background(
                        RoundedRectangle(cornerRadius: 6, style: .continuous)
                            .strokeBorder(
                                Theme.separator.opacity(0.5),
                                style: StrokeStyle(lineWidth: 1, dash: [3, 3])
                            )
                    )
            }
            .buttonStyle(.plain)
        }
        .frame(width: width, alignment: .top)
    }
}

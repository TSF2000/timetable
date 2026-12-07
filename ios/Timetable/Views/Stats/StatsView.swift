import SwiftUI
import SwiftData
import UniformTypeIdentifiers

struct StatsView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Lesson.startDate) private var lessons: [Lesson]
    @Query(sort: \Payment.date, order: .reverse) private var payments: [Payment]
    @Query(sort: \Student.name) private var students: [Student]

    @State private var range: StatsRange = .thisWeek
    @State private var customStart = DateHelp.addDays(Date(), -30)
    @State private var customEnd = Date()
    @State private var filter = LessonFilter()
    @State private var showFilter = false
    @State private var showPaymentEditor = false

    @State private var showExporter = false
    @State private var exportDocument: BackupDocument?
    @State private var exportName = "排课备份.json"
    @State private var showImporter = false
    @State private var pendingImportData: Data?
    @State private var showImportConfirm = false

    @State private var message = ""
    @State private var showMessage = false

    enum StatsRange: String, CaseIterable, Identifiable {
        case thisWeek
        case thisMonth
        case last30
        case all
        case custom

        var id: String { rawValue }

        var title: String {
            switch self {
            case .thisWeek: return "本周"
            case .thisMonth: return "本月"
            case .last30: return "近30天"
            case .all: return "全部"
            case .custom: return "自定义"
            }
        }
    }

    private struct StudentStat: Identifiable {
        let id: UUID
        let name: String
        let regular: Int
        let review: Int
        let trial: Int
        var total: Int { regular + review + trial }
    }

    // MARK: - 数据

    private var bounds: (start: Date?, end: Date?) {
        let now = Date()
        switch range {
        case .thisWeek:
            let start = DateHelp.weekStart(containing: now)
            return (start, DateHelp.addDays(start, 7))
        case .thisMonth:
            var components = DateHelp.calendar.dateComponents([.year, .month], from: now)
            components.day = 1
            let start = DateHelp.calendar.date(from: components) ?? now
            return (start, DateHelp.addMonths(start, 1))
        case .last30:
            let start = DateHelp.addDays(DateHelp.startOfDay(now), -29)
            return (start, DateHelp.addDays(DateHelp.startOfDay(now), 1))
        case .all:
            return (nil, nil)
        case .custom:
            let start = DateHelp.startOfDay(min(customStart, customEnd))
            let end = DateHelp.addDays(DateHelp.startOfDay(max(customStart, customEnd)), 1)
            return (start, end)
        }
    }

    private func inRange(_ date: Date) -> Bool {
        let bound = bounds
        if let start = bound.start, date < start { return false }
        if let end = bound.end, date >= end { return false }
        return true
    }

    private var rangeLessons: [Lesson] {
        lessons.filter { inRange($0.startDate) && filter.matches($0) }
    }

    private var completedLessons: [Lesson] {
        rangeLessons.filter { $0.isCompleted }
    }

    private func completedCount(_ kind: LessonKind) -> Int {
        completedLessons.filter { $0.kind == kind }.count
    }

    private var studentLessonTotal: Int {
        completedLessons.reduce(0) { sum, lesson in
            sum + lesson.participants.filter {
                filter.studentID == nil || $0.student?.id == filter.studentID
            }.count
        }
    }

    private var filteredPayments: [Payment] {
        payments.filter { payment in
            guard inRange(payment.date), let student = payment.student else { return false }
            if let studentID = filter.studentID, student.id != studentID { return false }
            if let stageRaw = filter.stageRaw, student.stageRaw != stageRaw { return false }
            return true
        }
    }

    private var paymentTotal: Double {
        filteredPayments.reduce(0) { $0 + $1.amount }
    }

    private var breakdown: [StudentStat] {
        var dict: [UUID: (name: String, regular: Int, review: Int, trial: Int)] = [:]
        for lesson in completedLessons {
            for participant in lesson.participants {
                guard let student = participant.student else { continue }
                var entry = dict[student.id] ?? (student.name, 0, 0, 0)
                switch lesson.kind {
                case .regular: entry.regular += 1
                case .review: entry.review += 1
                case .trial: entry.trial += 1
                }
                dict[student.id] = entry
            }
        }
        return dict.map { key, value in
            StudentStat(id: key, name: value.name, regular: value.regular, review: value.review, trial: value.trial)
        }
        .sorted { $0.total > $1.total }
    }

    private var rangeDescription: String {
        switch range {
        case .all:
            return "全部时间"
        case .custom:
            return "\(DateHelp.fullDate(min(customStart, customEnd))) — \(DateHelp.fullDate(max(customStart, customEnd)))"
        default:
            let bound = bounds
            guard let start = bound.start, let end = bound.end else { return "" }
            return "\(DateHelp.fullDate(start)) — \(DateHelp.fullDate(DateHelp.addDays(end, -1)))"
        }
    }

    // MARK: - View

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 14) {
                    rangeCard
                    filterCard
                    summaryCard
                    breakdownCard
                    paymentsCard
                    backupCard
                }
                .padding(16)
            }
            .background(Theme.pageBackground)
            .navigationTitle("统计 / 收款")
            .navigationBarTitleDisplayMode(.inline)
            .sheet(isPresented: $showFilter) {
                FilterSheet(filter: $filter)
            }
            .sheet(isPresented: $showPaymentEditor) {
                PaymentEditorView(presetStudent: nil)
            }
            .fileExporter(
                isPresented: $showExporter,
                document: exportDocument,
                contentType: .json,
                defaultFilename: exportName
            ) { result in
                switch result {
                case .success:
                    presentMessage("备份已导出。")
                case .failure(let error):
                    presentMessage("导出失败：\(error.localizedDescription)")
                }
                exportDocument = nil
            }
            .fileImporter(isPresented: $showImporter, allowedContentTypes: [.json]) { result in
                switch result {
                case .success(let url):
                    let accessing = url.startAccessingSecurityScopedResource()
                    defer { if accessing { url.stopAccessingSecurityScopedResource() } }
                    do {
                        let data = try Data(contentsOf: url)
                        pendingImportData = data
                        showImportConfirm = true
                    } catch {
                        presentMessage("读取文件失败：\(error.localizedDescription)")
                    }
                case .failure(let error):
                    presentMessage("选择文件失败：\(error.localizedDescription)")
                }
            }
            .confirmationDialog("导入备份", isPresented: $showImportConfirm, titleVisibility: .visible) {
                Button("覆盖导入", role: .destructive) { applyImport() }
                Button("取消", role: .cancel) { pendingImportData = nil }
            } message: {
                Text("导入会覆盖当前全部学生、课程与收款数据，且不可撤销。")
            }
            .alert("提示", isPresented: $showMessage) {
                Button("好", role: .cancel) {}
            } message: {
                Text(message)
            }
        }
    }

    private var rangeCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(StatsRange.allCases) { item in
                        Button {
                            withAnimation(.easeInOut(duration: 0.15)) { range = item }
                        } label: {
                            Text(item.title)
                                .font(.footnote.weight(.medium))
                                .padding(.horizontal, 13)
                                .padding(.vertical, 6)
                                .background(range == item ? Theme.accent : Theme.subtleBackground)
                                .foregroundStyle(range == item ? Color.white : Color.secondary)
                                .clipShape(Capsule())
                        }
                        .buttonStyle(.plain)
                    }
                }
            }

            if range == .custom {
                HStack(spacing: 8) {
                    DatePicker("开始", selection: $customStart, displayedComponents: .date)
                        .labelsHidden()
                    Text("—").foregroundStyle(.secondary)
                    DatePicker("结束", selection: $customEnd, displayedComponents: .date)
                        .labelsHidden()
                }
                .font(.footnote)
            } else {
                Text(rangeDescription)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
        .cardStyle(padding: 12)
    }

    private var filterCard: some View {
        HStack(spacing: 10) {
            Button {
                showFilter = true
            } label: {
                HStack(spacing: 10) {
                    Image(systemName: filter.isEmpty
                          ? "line.3.horizontal.decrease.circle"
                          : "line.3.horizontal.decrease.circle.fill")
                        .font(.title3)
                        .foregroundStyle(Theme.accent)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(filter.isEmpty ? "组合筛选" : "已筛选 \(filter.activeCount) 项")
                            .font(.footnote.weight(.semibold))
                            .foregroundStyle(.primary)
                        Text(filter.isEmpty
                             ? "阶段 · 科目 · 课次类型 · 形式 · 班型"
                             : filter.chips.joined(separator: " · "))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .lineLimit(1)
                    }
                    Spacer()
                }
            }
            .buttonStyle(.plain)

            if !filter.isEmpty {
                Button("清除") { filter.reset() }
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(Theme.accent)
            }
        }
        .cardStyle(padding: 12)
    }

    private var summaryCard: some View {
        VStack(spacing: 12) {
            HStack {
                Text("课时统计")
                    .font(.headline)
                Spacer()
                Text("仅统计已上完的课程")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            HStack(spacing: 0) {
                kindCell(.regular)
                divider
                kindCell(.review)
                divider
                kindCell(.trial)
            }

            Divider()

            HStack(spacing: 0) {
                summaryItem("课程节数", "\(completedLessons.count)")
                summaryItem("学生课时", "\(studentLessonTotal)")
                summaryItem("收款合计", Money.text(paymentTotal))
            }
        }
        .cardStyle()
    }

    private var divider: some View {
        Rectangle()
            .fill(Theme.separator.opacity(0.4))
            .frame(width: 1, height: 30)
    }

    private func kindCell(_ kind: LessonKind) -> some View {
        VStack(spacing: 3) {
            Text(kind.title)
                .font(.caption2)
                .foregroundStyle(.secondary)
            HStack(alignment: .firstTextBaseline, spacing: 2) {
                Text("\(completedCount(kind))")
                    .font(.title3.weight(.bold))
                    .foregroundStyle(kind.color)
                Text("节")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity)
    }

    private func summaryItem(_ title: String, _ value: String) -> some View {
        VStack(spacing: 3) {
            Text(value)
                .font(.subheadline.weight(.semibold))
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            Text(title)
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }

    private var breakdownCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("按学生统计")
                    .font(.headline)
                Spacer()
                Text("正课 / 复习 / 试听")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            if breakdown.isEmpty {
                Text("当前筛选范围内没有已上课程。")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(breakdown) { item in
                    HStack {
                        Text(item.name)
                            .font(.subheadline.weight(.medium))
                        Spacer()
                        HStack(spacing: 10) {
                            miniCount("正", item.regular, Theme.colorRegular)
                            miniCount("复", item.review, Theme.colorReview)
                            miniCount("试", item.trial, Theme.colorTrial)
                        }
                        Text("共 \(item.total)")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                            .frame(width: 34, alignment: .trailing)
                    }
                }
            }
        }
        .cardStyle()
    }

    private func miniCount(_ label: String, _ value: Int, _ color: Color) -> some View {
        Text("\(label) \(value)")
            .font(.caption2.weight(.medium))
            .foregroundStyle(value > 0 ? color : Color.secondary.opacity(0.5))
    }

    private var paymentsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("收款记录")
                    .font(.headline)
                Spacer()
                Button {
                    showPaymentEditor = true
                } label: {
                    Label("记一笔", systemImage: "plus")
                        .font(.footnote.weight(.semibold))
                }
            }

            Text("合计 \(Money.text(paymentTotal)) · \(filteredPayments.count) 笔")
                .font(.caption)
                .foregroundStyle(.secondary)

            if filteredPayments.isEmpty {
                Text("当前时间范围内没有收款记录。")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            } else {
                ForEach(filteredPayments) { payment in
                    paymentRow(payment)
                    if payment.id != filteredPayments.last?.id {
                        Divider()
                    }
                }
            }
        }
        .cardStyle()
    }

    private func paymentRow(_ payment: Payment) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: payment.kind.icon)
                .font(.footnote)
                .foregroundStyle(Theme.accent)
                .frame(width: 26, height: 26)
                .background(Theme.accent.opacity(0.12))
                .clipShape(Circle())

            VStack(alignment: .leading, spacing: 3) {
                Text(payment.student?.name ?? "未知学生")
                    .font(.subheadline.weight(.medium))
                Text(payment.detailText)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                if !payment.note.isEmpty {
                    Text(payment.note)
                        .font(.caption2)
                        .foregroundStyle(.secondary)
                }
            }

            Spacer()

            VStack(alignment: .trailing, spacing: 3) {
                Text(Money.text(payment.amount))
                    .font(.subheadline.weight(.semibold))
                Text(DateHelp.shortDate(payment.date))
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }
        }
        .contextMenu {
            Button(role: .destructive) {
                context.delete(payment)
                try? context.save()
            } label: {
                Label("删除记录", systemImage: "trash")
            }
        }
    }

    private var backupCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text("数据备份")
                .font(.headline)
            Text("所有数据只保存在本机。建议定期导出 JSON 备份，换机或重装后导入恢复。")
                .font(.caption)
                .foregroundStyle(.secondary)

            HStack(spacing: 10) {
                Button {
                    exportBackup()
                } label: {
                    Label("导出备份", systemImage: "square.and.arrow.up")
                        .font(.footnote.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Theme.accent)
                        .foregroundStyle(.white)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .buttonStyle(.plain)

                Button {
                    showImporter = true
                } label: {
                    Label("导入备份", systemImage: "square.and.arrow.down")
                        .font(.footnote.weight(.semibold))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Theme.subtleBackground)
                        .foregroundStyle(.primary)
                        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
                }
                .buttonStyle(.plain)
            }
        }
        .cardStyle()
    }

    // MARK: - 操作

    private func exportBackup() {
        do {
            let data = try BackupManager.exportData(context: context)
            exportDocument = BackupDocument(data: data)
            let formatter = DateFormatter()
            formatter.dateFormat = "yyyyMMdd"
            exportName = "排课备份-\(formatter.string(from: Date())).json"
            showExporter = true
        } catch {
            presentMessage("导出失败：\(error.localizedDescription)")
        }
    }

    private func applyImport() {
        defer { pendingImportData = nil }
        guard let data = pendingImportData else { return }
        do {
            try BackupManager.importData(data, context: context)
            NotificationManager.shared.cancelAll()
            let allLessons = try context.fetch(FetchDescriptor<Lesson>())
            NotificationManager.shared.reschedule(allLessons)
            presentMessage("导入完成，共恢复 \(allLessons.count) 节课。")
        } catch {
            presentMessage("导入失败：\(error.localizedDescription)")
        }
    }

    private func presentMessage(_ text: String) {
        message = text
        showMessage = true
    }
}

import SwiftUI
import SwiftData

struct LessonEditorView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Student.name) private var allStudents: [Student]
    @Query(sort: \Lesson.startDate) private var allLessons: [Lesson]

    let lesson: Lesson?
    let initialDate: Date

    @State private var selectedIDs: [UUID]
    @State private var kind: LessonKind
    @State private var subject: Subject
    @State private var stage: Stage
    @State private var stageOverridden = false
    @State private var format: LessonFormat
    @State private var classKind: ClassKind
    @State private var date: Date
    @State private var startTime: Date
    @State private var endTime: Date
    @State private var reminderEnabled: Bool
    @State private var reminderMinutes: Int
    @State private var repeatWeekly: Bool
    @State private var repeatEndDate: Date
    @State private var isCompleted: Bool

    @State private var showScopeDialog = false
    @State private var scopeAction: ScopeAction = .save
    @State private var showSimpleDelete = false
    @State private var showValidation = false
    @State private var validationMessage = ""

    private enum ScopeAction {
        case save
        case delete
    }

    private enum SaveScope {
        case single
        case all
    }

    init(lesson: Lesson?, initialDate: Date) {
        self.lesson = lesson
        self.initialDate = initialDate

        let day = DateHelp.startOfDay(initialDate)
        let defaultStart = DateHelp.defaultStartTime(on: day)
        let defaultEnd = defaultStart.addingTimeInterval(45 * 60)

        _selectedIDs = State(initialValue: lesson?.orderedStudents.map { $0.id } ?? [])
        _kind = State(initialValue: lesson?.kind ?? .regular)
        _subject = State(initialValue: lesson?.subject ?? .vocabulary)
        _stage = State(initialValue: lesson?.stage ?? .junior1)
        _format = State(initialValue: lesson?.format ?? .offline)
        _classKind = State(initialValue: lesson?.classKind ?? .oneOnOne)
        _date = State(initialValue: lesson.map { DateHelp.startOfDay($0.startDate) } ?? day)
        _startTime = State(initialValue: lesson?.startDate ?? defaultStart)
        _endTime = State(initialValue: lesson?.endDate ?? defaultEnd)
        _reminderEnabled = State(initialValue: lesson?.reminderEnabled ?? true)
        _reminderMinutes = State(initialValue: lesson?.reminderMinutes ?? 15)
        _repeatWeekly = State(initialValue: lesson?.seriesID != nil)
        _repeatEndDate = State(initialValue: DateHelp.addDays(
            lesson.map { DateHelp.startOfDay($0.startDate) } ?? day, 84
        ))
        _isCompleted = State(initialValue: lesson?.isCompleted ?? false)
    }

    private var selectedStudents: [Student] {
        selectedIDs.compactMap { id in allStudents.first(where: { $0.id == id }) }
    }

    private var selectedSummary: String {
        let names = selectedStudents.map { $0.name }
        guard !names.isEmpty else { return "未选择" }
        if names.count <= 2 { return names.joined(separator: "、") }
        return names.prefix(2).joined(separator: "、") + " +\(names.count - 2)"
    }

    private var stageBinding: Binding<Stage> {
        Binding(
            get: { stage },
            set: { newValue in
                stageOverridden = true
                stage = newValue
            }
        )
    }

    var body: some View {
        NavigationStack {
            Form {
                studentSection
                infoSection
                timeSection
                reminderSection
                repeatSection
                if lesson != nil {
                    Section {
                        Button(role: .destructive) {
                            handleDeleteTap()
                        } label: {
                            HStack {
                                Spacer()
                                Text("删除课程")
                                Spacer()
                            }
                        }
                    }
                }
            }
            .navigationTitle(lesson == nil ? "新增排课" : "编辑课程")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("保存") { handleSaveTap() }
                        .fontWeight(.semibold)
                }
            }
            .onAppear(perform: loadSeriesInfo)
            .onChange(of: selectedIDs) { _, newValue in
                guard !stageOverridden, let first = newValue.first,
                      let student = allStudents.first(where: { $0.id == first }) else { return }
                stage = student.stage
            }
            .onChange(of: classKind) { _, newValue in
                if newValue == .oneOnOne, selectedIDs.count > 1 {
                    selectedIDs = Array(selectedIDs.prefix(1))
                }
            }
            .confirmationDialog("请选择生效范围", isPresented: $showScopeDialog, titleVisibility: .visible) {
                Button("仅此次") { perform(scope: .single) }
                Button("此后全部") { perform(scope: .all) }
                Button("取消", role: .cancel) {}
            } message: {
                Text("该课程属于每周重复系列。")
            }
            .alert("删除这节课？", isPresented: $showSimpleDelete) {
                Button("删除", role: .destructive) { deleteSingle() }
                Button("取消", role: .cancel) {}
            }
            .alert("无法保存", isPresented: $showValidation) {
                Button("知道了", role: .cancel) {}
            } message: {
                Text(validationMessage)
            }
        }
    }

    // MARK: - Sections

    private var studentSection: some View {
        Section {
            NavigationLink {
                StudentPickerView(selectedIDs: $selectedIDs, classKind: classKind)
            } label: {
                HStack {
                    Label("学生", systemImage: "person.2")
                        .foregroundStyle(.primary)
                    Spacer()
                    Text(selectedSummary)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)
                }
            }

            if classKind == .group {
                Text("班课学生共享同一节课的课程属性；标记已上完时，每人各自扣 1 节课时。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
        }
    }

    private var infoSection: some View {
        Section {
            Picker("课次类型", selection: $kind) {
                ForEach(LessonKind.allCases) { item in
                    Text(item.title).tag(item)
                }
            }
            .pickerStyle(.segmented)

            Picker("科目", selection: $subject) {
                ForEach(Subject.allCases) { item in
                    Text(item.title).tag(item)
                }
            }

            Picker("阶段", selection: stageBinding) {
                ForEach(Stage.allCases) { item in
                    Text(item.title).tag(item)
                }
            }

            Picker("上课形式", selection: $format) {
                ForEach(LessonFormat.allCases) { item in
                    Text(item.title).tag(item)
                }
            }
            .pickerStyle(.segmented)

            Picker("班型", selection: $classKind) {
                ForEach(ClassKind.allCases) { item in
                    Text(item.title).tag(item)
                }
            }
            .pickerStyle(.segmented)
        } header: {
            Text("课程属性")
        } footer: {
            Text("阶段默认取自学生档案，可在此单节覆盖。")
        }
    }

    private var timeSection: some View {
        Section {
            DatePicker("日期", selection: $date, displayedComponents: .date)
            DatePicker("开始时间", selection: $startTime, displayedComponents: .hourAndMinute)
            DatePicker("结束时间", selection: $endTime, displayedComponents: .hourAndMinute)
            Toggle("已上完", isOn: $isCompleted)
        } header: {
            Text("时间")
        } footer: {
            if classKind == .group {
                Text("标记已上完时，班课内每位学生各扣 1 节课时。")
            }
        }
    }

    private var reminderSection: some View {
        Section {
            Toggle("课前提醒", isOn: $reminderEnabled)
            if reminderEnabled {
                Picker("提前时间", selection: $reminderMinutes) {
                    ForEach([5, 10, 15, 20, 30, 60], id: \.self) { minutes in
                        Text("\(minutes) 分钟").tag(minutes)
                    }
                }
            }
        } header: {
            Text("提醒")
        } footer: {
            Text("使用本地通知，关闭后不再提醒。")
        }
    }

    @ViewBuilder
    private var repeatSection: some View {
        if lesson == nil {
            Section {
                Toggle("每周重复", isOn: $repeatWeekly)
                if repeatWeekly {
                    DatePicker("重复结束日期", selection: $repeatEndDate, displayedComponents: .date)
                }
            } header: {
                Text("重复")
            } footer: {
                Text("寒暑假可提前结束本次重复，再新建学期段。")
            }
        } else if lesson?.seriesID != nil {
            Section {
                DatePicker("重复结束日期", selection: $repeatEndDate, displayedComponents: .date)
            } header: {
                Text("重复系列")
            } footer: {
                Text("选择「此后全部」时：缩短结束日期会删除之后的课程，延长会补齐。日期修改仅对单次生效。")
            }
        }
    }

    // MARK: - Actions

    private func loadSeriesInfo() {
        guard let lesson, let seriesID = lesson.seriesID else { return }
        repeatWeekly = true
        let days = allLessons
            .filter { $0.seriesID == seriesID }
            .map { DateHelp.startOfDay($0.startDate) }
        if let lastDay = days.max() {
            repeatEndDate = lastDay
        }
    }

    private func handleSaveTap() {
        guard !selectedStudents.isEmpty else {
            validationMessage = "请至少选择一名学生。"
            showValidation = true
            return
        }
        if lesson?.seriesID != nil {
            scopeAction = .save
            showScopeDialog = true
        } else {
            save(scope: .single)
        }
    }

    private func handleDeleteTap() {
        if lesson?.seriesID != nil {
            scopeAction = .delete
            showScopeDialog = true
        } else {
            showSimpleDelete = true
        }
    }

    private func perform(scope: SaveScope) {
        switch scopeAction {
        case .save:
            save(scope: scope)
        case .delete:
            guard let lesson else { return }
            let targets: [Lesson]
            if scope == .all {
                let day = DateHelp.startOfDay(lesson.startDate)
                guard let seriesID = lesson.seriesID else {
                    targets = [lesson]
                    deleteAfterDismiss(targets)
                    return
                }
                targets = allLessons.filter {
                    $0.seriesID == seriesID && DateHelp.startOfDay($0.startDate) >= day
                }
            } else {
                targets = [lesson]
            }
            deleteAfterDismiss(targets)
        }
    }

    private func deleteSingle() {
        guard let lesson else { return }
        deleteAfterDismiss([lesson])
    }

    private func deleteAfterDismiss(_ targets: [Lesson]) {
        guard !targets.isEmpty else { return }
        dismiss()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            LessonService.delete(targets, context: context)
            try? context.save()
        }
    }

    private func save(scope: SaveScope) {
        let students = selectedStudents
        guard !students.isEmpty else { return }

        if reminderEnabled {
            Task { await NotificationManager.shared.requestAuthorizationIfNeeded() }
        }

        let start = DateHelp.combine(day: date, time: startTime)
        let end = DateHelp.combine(day: date, time: endTime)
        guard end > start else {
            validationMessage = "结束时间需要晚于开始时间。"
            showValidation = true
            return
        }

        if let lesson {
            if scope == .all, lesson.seriesID != nil {
                updateSeries(anchor: lesson, students: students)
            } else {
                applyFields(to: lesson, useDate: true)
                LessonService.syncParticipants(lesson: lesson, students: students, context: context)
                if lesson.isCompleted != isCompleted {
                    LessonService.setCompleted(lesson, completed: isCompleted, context: context)
                }
                NotificationManager.shared.schedule(for: lesson)
            }
        } else {
            createNew(students: students, start: start, end: end)
        }

        try? context.save()
        dismiss()
    }

    private func applyFields(to target: Lesson, useDate: Bool) {
        target.kind = kind
        target.subject = subject
        target.stage = stage
        target.format = format
        target.classKind = classKind
        target.reminderEnabled = reminderEnabled
        target.reminderMinutes = reminderMinutes

        if useDate {
            target.startDate = DateHelp.combine(day: date, time: startTime)
            target.endDate = DateHelp.combine(day: date, time: endTime)
        } else {
            let day = target.startDate
            target.startDate = DateHelp.combine(day: day, time: startTime)
            target.endDate = DateHelp.combine(day: day, time: endTime)
        }
    }

    private func createNew(students: [Student], start: Date, end: Date) {
        let seriesID: UUID? = repeatWeekly ? UUID() : nil

        guard repeatWeekly else {
            LessonService.createLesson(
                context: context,
                students: students,
                kind: kind,
                subject: subject,
                stage: stage,
                format: format,
                classKind: classKind,
                start: start,
                end: end,
                reminderEnabled: reminderEnabled,
                reminderMinutes: reminderMinutes,
                seriesID: nil
            )
            return
        }

        let firstDay = DateHelp.startOfDay(date)
        let endDay = max(DateHelp.startOfDay(repeatEndDate), firstDay)
        var day = firstDay
        var count = 0

        while day <= endDay && count < 120 {
            LessonService.createLesson(
                context: context,
                students: students,
                kind: kind,
                subject: subject,
                stage: stage,
                format: format,
                classKind: classKind,
                start: DateHelp.combine(day: day, time: startTime),
                end: DateHelp.combine(day: day, time: endTime),
                reminderEnabled: reminderEnabled,
                reminderMinutes: reminderMinutes,
                seriesID: seriesID
            )
            day = DateHelp.addDays(day, 7)
            count += 1
        }
    }

    private func updateSeries(anchor: Lesson, students: [Student]) {
        guard let seriesID = anchor.seriesID else { return }
        let anchorDay = DateHelp.startOfDay(anchor.startDate)
        let endDay = max(DateHelp.startOfDay(repeatEndDate), anchorDay)

        let future = allLessons.filter {
            $0.seriesID == seriesID && DateHelp.startOfDay($0.startDate) >= anchorDay
        }

        var keptDays = Set<Date>()

        for item in future {
            let day = DateHelp.startOfDay(item.startDate)
            if day > endDay {
                NotificationManager.shared.cancel(ids: [item.id])
                context.delete(item)
                continue
            }
            keptDays.insert(day)
            applyFields(to: item, useDate: false)
            LessonService.syncParticipants(lesson: item, students: students, context: context)
            NotificationManager.shared.schedule(for: item)
        }

        // 只对当前这节课应用「已上完」状态，避免整段误标
        if anchor.isCompleted != isCompleted {
            LessonService.setCompleted(anchor, completed: isCompleted, context: context)
        }

        var day = anchorDay
        while day <= endDay {
            if !keptDays.contains(day) {
                LessonService.createLesson(
                    context: context,
                    students: students,
                    kind: kind,
                    subject: subject,
                    stage: stage,
                    format: format,
                    classKind: classKind,
                    start: DateHelp.combine(day: day, time: startTime),
                    end: DateHelp.combine(day: day, time: endTime),
                    reminderEnabled: reminderEnabled,
                    reminderMinutes: reminderMinutes,
                    seriesID: seriesID
                )
            }
            day = DateHelp.addDays(day, 7)
        }
    }
}

// MARK: - 学生多选

struct StudentPickerView: View {
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Student.name) private var students: [Student]
    @Binding var selectedIDs: [UUID]
    let classKind: ClassKind

    @State private var search = ""

    private var filtered: [Student] {
        guard !search.isEmpty else { return students }
        return students.filter { $0.name.localizedCaseInsensitiveContains(search) }
    }

    var body: some View {
        List {
            if filtered.isEmpty {
                ContentUnavailableView(
                    "暂无学生",
                    systemImage: "person.2",
                    description: Text("请先在「学生」页添加学生档案")
                )
            } else {
                ForEach(filtered) { student in
                    Button {
                        toggle(student)
                    } label: {
                        HStack {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(student.name)
                                    .foregroundStyle(.primary)
                                Text("\(student.stage.title) · 剩余 \(student.packageRemaining) 课时")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            Spacer()
                            Image(systemName: selectedIDs.contains(student.id) ? "checkmark.circle.fill" : "circle")
                                .foregroundStyle(selectedIDs.contains(student.id) ? Theme.accent : Color.secondary.opacity(0.4))
                        }
                    }
                    .buttonStyle(.plain)
                }
            }
        }
        .searchable(text: $search, prompt: "搜索学生")
        .navigationTitle(classKind == .group ? "选择班课学生" : "选择学生")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button("完成") { dismiss() }
                    .fontWeight(.semibold)
            }
        }
    }

    private func toggle(_ student: Student) {
        if classKind == .oneOnOne {
            selectedIDs = [student.id]
            dismiss()
        } else {
            if let index = selectedIDs.firstIndex(of: student.id) {
                selectedIDs.remove(at: index)
            } else {
                selectedIDs.append(student.id)
            }
        }
    }
}

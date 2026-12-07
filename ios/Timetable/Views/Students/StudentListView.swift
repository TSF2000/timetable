import SwiftUI
import SwiftData

struct StudentListView: View {
    @Environment(\.modelContext) private var context
    @Query(sort: \Student.name) private var students: [Student]

    @State private var search = ""
    @State private var showAdd = false

    private var filtered: [Student] {
        guard !search.isEmpty else { return students }
        return students.filter { $0.name.localizedCaseInsensitiveContains(search) }
    }

    var body: some View {
        NavigationStack {
            List {
                ForEach(filtered) { student in
                    NavigationLink {
                        StudentDetailView(student: student)
                    } label: {
                        StudentRow(student: student)
                    }
                }
                .onDelete(perform: deleteStudents)
            }
            .listStyle(.insetGrouped)
            .overlay {
                if students.isEmpty {
                    ContentUnavailableView {
                        Label("还没有学生", systemImage: "person.2")
                    } description: {
                        Text("先添加学生档案，再开始排课。")
                    } actions: {
                        Button("添加学生") { showAdd = true }
                            .buttonStyle(.borderedProminent)
                            .tint(Theme.accent)
                    }
                }
            }
            .searchable(text: $search, prompt: "搜索学生")
            .navigationTitle("学生")
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button {
                        showAdd = true
                    } label: {
                        Image(systemName: "plus")
                    }
                }
            }
            .sheet(isPresented: $showAdd) {
                StudentEditorView(student: nil)
            }
        }
    }

    private func deleteStudents(at offsets: IndexSet) {
        let targets = offsets.map { filtered[$0] }
        for student in targets {
            context.delete(student)
        }
        try? context.save()

        if let allLessons = try? context.fetch(FetchDescriptor<Lesson>()) {
            for lesson in allLessons where lesson.participants.isEmpty {
                NotificationManager.shared.cancel(ids: [lesson.id])
                context.delete(lesson)
            }
            try? context.save()
        }
    }
}

private struct StudentRow: View {
    let student: Student

    var body: some View {
        HStack(spacing: 12) {
            ZStack {
                Circle()
                    .fill(Theme.accent.opacity(0.14))
                    .frame(width: 40, height: 40)
                Text(String(student.name.prefix(1)))
                    .font(.headline)
                    .foregroundStyle(Theme.accent)
            }

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(student.name)
                        .font(.body.weight(.semibold))
                    Text(student.stage.title)
                        .font(.system(size: 10, weight: .medium))
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(Theme.accent.opacity(0.12))
                        .foregroundStyle(Theme.accent)
                        .clipShape(Capsule())
                }
                Text("剩余 \(student.packageRemaining) 课时 · 已上 \(student.completedCount) 节")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            Spacer()

            if student.outstanding > 0 {
                VStack(alignment: .trailing, spacing: 2) {
                    Text("欠费")
                        .font(.system(size: 10))
                        .foregroundStyle(.secondary)
                    Text(Money.text(student.outstanding))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.red)
                }
            }
        }
        .padding(.vertical, 3)
    }
}

// MARK: - 学生档案编辑

struct StudentEditorView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    let student: Student?

    @State private var name: String
    @State private var stage: Stage
    @State private var priceText: String
    @State private var paymentMethod: String
    @State private var note: String
    @State private var showValidation = false

    init(student: Student?) {
        self.student = student
        _name = State(initialValue: student?.name ?? "")
        _stage = State(initialValue: student?.stage ?? .junior1)
        _priceText = State(initialValue: student.map { $0.pricePerLesson > 0 ? String(format: "%g", $0.pricePerLesson) : "" } ?? "")
        _paymentMethod = State(initialValue: student?.paymentMethod ?? "微信")
        _note = State(initialValue: student?.note ?? "")
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("基本信息") {
                    TextField("姓名", text: $name)
                    Picker("阶段", selection: $stage) {
                        ForEach(Stage.allCases) { item in
                            Text(item.title).tag(item)
                        }
                    }
                }

                Section("收费") {
                    HStack {
                        Text("课时单价")
                        Spacer()
                        TextField("0", text: $priceText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                            .frame(maxWidth: 120)
                        Text("元").foregroundStyle(.secondary)
                    }
                    Picker("默认收款方式", selection: $paymentMethod) {
                        ForEach(PaymentMethods.all, id: \.self) { method in
                            Text(method).tag(method)
                        }
                    }
                }

                Section("备注") {
                    TextField("如：家长沟通情况、学习目标…", text: $note, axis: .vertical)
                        .lineLimit(3...6)
                }
            }
            .navigationTitle(student == nil ? "添加学生" : "编辑档案")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("取消") { dismiss() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("保存") { save() }
                        .fontWeight(.semibold)
                }
            }
            .alert("无法保存", isPresented: $showValidation) {
                Button("知道了", role: .cancel) {}
            } message: {
                Text("请填写学生姓名。")
            }
        }
    }

    private func save() {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            showValidation = true
            return
        }
        let price = Double(priceText.trimmingCharacters(in: .whitespaces)) ?? 0

        if let student {
            student.name = trimmed
            student.stage = stage
            student.pricePerLesson = price
            student.paymentMethod = paymentMethod
            student.note = note
        } else {
            let newStudent = Student(
                name: trimmed,
                stage: stage,
                note: note,
                pricePerLesson: price,
                paymentMethod: paymentMethod
            )
            context.insert(newStudent)
        }
        try? context.save()
        dismiss()
    }
}

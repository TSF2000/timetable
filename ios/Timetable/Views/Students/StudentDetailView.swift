import SwiftUI
import SwiftData

struct StudentDetailView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss

    let student: Student

    @State private var showPayment = false
    @State private var showEdit = false
    @State private var showDelete = false

    var body: some View {
        ScrollView {
            VStack(spacing: 14) {
                metricsCard
                infoCard
                actionButtons
                paymentsCard
                lessonsCard
            }
            .padding(16)
        }
        .background(Theme.pageBackground)
        .navigationTitle(student.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Menu {
                    Button { showEdit = true } label: {
                        Label("编辑档案", systemImage: "pencil")
                    }
                    Button(role: .destructive) { showDelete = true } label: {
                        Label("删除学生", systemImage: "trash")
                    }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
        .sheet(isPresented: $showPayment) {
            PaymentEditorView(presetStudent: student)
        }
        .sheet(isPresented: $showEdit) {
            StudentEditorView(student: student)
        }
        .alert("删除学生？", isPresented: $showDelete) {
            Button("删除", role: .destructive) { deleteStudent() }
            Button("取消", role: .cancel) {}
        } message: {
            Text("将删除该学生的档案与收款记录，并从所有课程中移除。")
        }
    }

    // MARK: - 指标

    private var metricsCard: some View {
        LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 14) {
            metric("剩余课时", "\(student.packageRemaining) 节", Theme.accent)
            metric("累计已上", "\(student.completedCount) 节", .primary)
            metric("累计收款", Money.text(student.totalReceived), .primary)
            metric("欠费", Money.text(student.outstanding), student.outstanding > 0 ? .red : .secondary)
        }
        .cardStyle()
    }

    private func metric(_ title: String, _ value: String, _ color: Color) -> some View {
        VStack(spacing: 4) {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(value)
                .font(.title3.weight(.bold))
                .foregroundStyle(color)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .padding(.vertical, 8)
        .background(Theme.subtleBackground.opacity(0.5))
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
    }

    // MARK: - 基本信息

    private var infoCard: some View {
        VStack(spacing: 10) {
            infoRow("阶段", student.stage.title)
            Divider()
            infoRow("课时单价", student.pricePerLesson > 0 ? "\(Money.text(student.pricePerLesson)) / 节" : "未设置")
            Divider()
            infoRow("默认收款方式", student.paymentMethod)
            if !student.note.isEmpty {
                Divider()
                VStack(alignment: .leading, spacing: 4) {
                    Text("备注").font(.caption).foregroundStyle(.secondary)
                    Text(student.note).font(.subheadline)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .cardStyle()
    }

    private func infoRow(_ title: String, _ value: String) -> some View {
        HStack {
            Text(title)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Spacer()
            Text(value)
                .font(.subheadline)
                .multilineTextAlignment(.trailing)
        }
    }

    private var actionButtons: some View {
        HStack(spacing: 10) {
            Button {
                showPayment = true
            } label: {
                Label("记一笔收款", systemImage: "creditcard")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(Theme.accent)
                    .foregroundStyle(.white)
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)

            Button {
                showEdit = true
            } label: {
                Label("编辑档案", systemImage: "pencil")
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 11)
                    .background(Theme.cardBackground)
                    .foregroundStyle(.primary)
                    .overlay(
                        RoundedRectangle(cornerRadius: 12, style: .continuous)
                            .strokeBorder(Theme.separator.opacity(0.5), lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
            .buttonStyle(.plain)
        }
    }

    // MARK: - 收款记录

    private var paymentsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("收款记录")
                    .font(.headline)
                Spacer()
                Button {
                    showPayment = true
                } label: {
                    Label("记一笔", systemImage: "plus")
                        .font(.footnote.weight(.semibold))
                }
            }

            if student.payments.isEmpty {
                Text("暂无收款记录")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                ForEach(student.sortedPayments) { payment in
                    paymentRow(payment)
                    if payment.id != student.sortedPayments.last?.id {
                        Divider()
                    }
                }
            }
        }
        .cardStyle()
    }

    private func paymentRow(_ payment: Payment) -> some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 3) {
                Text(payment.kind.title)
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

    // MARK: - 上课记录

    private var lessonsCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text("上课记录")
                    .font(.headline)
                Spacer()
                Text("\(student.allLessons.count) 节")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
            }

            if student.allLessons.isEmpty {
                Text("暂无课程记录")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                ForEach(student.allLessons) { lesson in
                    lessonRow(lesson)
                    if lesson.id != student.allLessons.last?.id {
                        Divider()
                    }
                }
            }
        }
        .cardStyle()
    }

    private func lessonRow(_ lesson: Lesson) -> some View {
        HStack(spacing: 10) {
            RoundedRectangle(cornerRadius: 3)
                .fill(lesson.isCompleted ? Theme.doneBackground : lesson.kind.tint)
                .frame(width: 4, height: 32)

            VStack(alignment: .leading, spacing: 3) {
                Text("\(DateHelp.shortDate(lesson.startDate)) \(lesson.timeText)")
                    .font(.subheadline.weight(.medium))
                Text("\(lesson.kind.title) · \(lesson.subject.title) · \(lesson.stage.title) · \(lesson.classKind.title)")
                    .font(.caption2)
                    .foregroundStyle(.secondary)
            }

            Spacer()

            Text(lesson.isCompleted ? "已上" : "待上")
                .font(.system(size: 10, weight: .medium))
                .padding(.horizontal, 7)
                .padding(.vertical, 3)
                .background(lesson.isCompleted ? Theme.doneBackground : lesson.kind.tint)
                .foregroundStyle(lesson.isCompleted ? Color.secondary : lesson.kind.color)
                .clipShape(Capsule())
        }
    }

    // MARK: - 删除

    private func deleteStudent() {
        // 先退出详情页，等界面卸载后再删除，避免访问已删除的模型
        let target = student
        dismiss()
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            context.delete(target)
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
}

// MARK: - 收款录入

struct PaymentEditorView: View {
    @Environment(\.modelContext) private var context
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Student.name) private var students: [Student]

    let presetStudent: Student?

    @State private var selectedID: UUID?
    @State private var kind: PaymentKind = .package
    @State private var amountText = ""
    @State private var countText = "10"
    @State private var date = Date()
    @State private var note = ""
    @State private var showValidation = false
    @State private var validationMessage = ""

    init(presetStudent: Student?) {
        self.presetStudent = presetStudent
        _selectedID = State(initialValue: presetStudent?.id)
    }

    private var chosenStudent: Student? {
        if let presetStudent { return presetStudent }
        guard let selectedID else { return nil }
        return students.first { $0.id == selectedID }
    }

    var body: some View {
        NavigationStack {
            Form {
                Section("学生") {
                    if let presetStudent {
                        LabeledContent("学生", value: presetStudent.name)
                    } else {
                        Picker("学生", selection: $selectedID) {
                            Text("请选择").tag(nil as UUID?)
                            ForEach(students) { student in
                                Text(student.name).tag(Optional(student.id))
                            }
                        }
                    }
                    LabeledContent("当前剩余", value: "\(chosenStudent?.packageRemaining ?? 0) 课时")
                }

                Section("收款") {
                    Picker("类型", selection: $kind) {
                        ForEach(PaymentKind.allCases) { item in
                            Text(item.title).tag(item)
                        }
                    }
                    .pickerStyle(.segmented)

                    HStack {
                        Text("金额")
                        Spacer()
                        TextField("0", text: $amountText)
                            .keyboardType(.decimalPad)
                            .multilineTextAlignment(.trailing)
                        Text("元").foregroundStyle(.secondary)
                    }

                    if kind == .package {
                        HStack {
                            Text("课时数")
                            Spacer()
                            TextField("10", text: $countText)
                                .keyboardType(.numberPad)
                                .multilineTextAlignment(.trailing)
                            Text("节").foregroundStyle(.secondary)
                        }
                    }

                    DatePicker("收款日期", selection: $date, displayedComponents: .date)
                    TextField("备注（可选）", text: $note)
                }

                if kind == .package, let count = Int(countText), count > 0 {
                    Section {
                        Text("将增加 \(count) 节套餐课时，之后课程标为已上时自动扣减并显示剩余。")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("记一笔收款")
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
                Text(validationMessage)
            }
        }
    }

    private func save() {
        guard let student = chosenStudent else {
            validationMessage = "请选择学生。"
            showValidation = true
            return
        }
        guard let amount = Double(amountText.trimmingCharacters(in: .whitespaces)), amount > 0 else {
            validationMessage = "请填写有效金额。"
            showValidation = true
            return
        }

        let count = Int(countText.trimmingCharacters(in: .whitespaces)) ?? 0
        if kind == .package && count <= 0 {
            validationMessage = "套餐课时数需要大于 0。"
            showValidation = true
            return
        }

        let payment = Payment(
            kind: kind,
            amount: amount,
            lessonCount: count,
            date: date,
            note: note.trimmingCharacters(in: .whitespacesAndNewlines),
            student: student
        )
        context.insert(payment)
        try? context.save()
        dismiss()
    }
}

import SwiftUI
import SwiftData

struct FilterSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Query(sort: \Student.name) private var students: [Student]
    @Binding var filter: LessonFilter

    var body: some View {
        NavigationStack {
            Form {
                Section("课程属性") {
                    Picker("阶段", selection: $filter.stageRaw) {
                        Text("全部").tag(nil as String?)
                        ForEach(Stage.allCases) { stage in
                            Text(stage.title).tag(stage.rawValue as String?)
                        }
                    }
                    Picker("科目", selection: $filter.subjectRaw) {
                        Text("全部").tag(nil as String?)
                        ForEach(Subject.allCases) { subject in
                            Text(subject.title).tag(subject.rawValue as String?)
                        }
                    }
                    Picker("课次类型", selection: $filter.kindRaw) {
                        Text("全部").tag(nil as String?)
                        ForEach(LessonKind.allCases) { kind in
                            Text(kind.title).tag(kind.rawValue as String?)
                        }
                    }
                    Picker("上课形式", selection: $filter.formatRaw) {
                        Text("全部").tag(nil as String?)
                        ForEach(LessonFormat.allCases) { format in
                            Text(format.title).tag(format.rawValue as String?)
                        }
                    }
                    Picker("班型", selection: $filter.classKindRaw) {
                        Text("全部").tag(nil as String?)
                        ForEach(ClassKind.allCases) { classKind in
                            Text(classKind.title).tag(classKind.rawValue as String?)
                        }
                    }
                }

                Section("学生") {
                    Picker("指定学生", selection: $filter.studentID) {
                        Text("全部").tag(nil as UUID?)
                        ForEach(students) { student in
                            Text(student.name).tag(Optional(student.id))
                        }
                    }
                }

                Section {
                    Button("清除全部筛选", role: .destructive) {
                        filter.reset()
                    }
                } footer: {
                    Text("筛选会同时作用于课表与统计。")
                }
            }
            .navigationTitle("组合筛选")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button("重置") { filter.reset() }
                }
                ToolbarItem(placement: .topBarTrailing) {
                    Button("完成") { dismiss() }
                        .fontWeight(.semibold)
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

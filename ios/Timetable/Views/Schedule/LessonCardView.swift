import SwiftUI

struct LessonCardView: View {
    let lesson: Lesson

    private var accent: Color {
        lesson.isCompleted ? Theme.doneText : lesson.kind.color
    }

    private var background: Color {
        lesson.isCompleted ? Theme.doneBackground : lesson.kind.tint
    }

    var body: some View {
        HStack(spacing: 0) {
            Rectangle()
                .fill(accent)
                .frame(width: 3)

            VStack(alignment: .leading, spacing: 3) {
                HStack(spacing: 3) {
                    Text(lesson.studentSummary)
                        .font(.system(size: 11, weight: .semibold))
                        .foregroundStyle(lesson.isCompleted ? Color.secondary : Color.primary)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)
                    if lesson.reminderEnabled && !lesson.isCompleted {
                        Image(systemName: "bell.fill")
                            .font(.system(size: 7))
                            .foregroundStyle(Color.secondary.opacity(0.7))
                    }
                    Spacer(minLength: 0)
                }

                Text("\(lesson.kind.title) · \(lesson.subject.title)")
                    .font(.system(size: 10))
                    .foregroundStyle(accent)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)

                Text(lesson.isCompleted ? "\(lesson.timeText) · 已上" : lesson.timeText)
                    .font(.system(size: 9))
                    .foregroundStyle(Color.secondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            }
            .padding(.horizontal, 6)
            .padding(.vertical, 6)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(background)
        .clipShape(RoundedRectangle(cornerRadius: 7, style: .continuous))
        .contentShape(Rectangle())
    }
}

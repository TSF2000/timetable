import Foundation

enum DateHelp {
    static var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.firstWeekday = 2
        cal.locale = Locale(identifier: "zh_CN")
        cal.timeZone = .current
        return cal
    }

    static func startOfDay(_ date: Date) -> Date {
        calendar.startOfDay(for: date)
    }

    /// 所在周的周一（00:00）
    static func weekStart(containing date: Date) -> Date {
        let day = startOfDay(date)
        let weekday = calendar.component(.weekday, from: day) // 1 = 周日
        let offset = (weekday + 5) % 7 // 周一 = 0 ... 周日 = 6
        return addDays(day, -offset)
    }

    static func addDays(_ date: Date, _ value: Int) -> Date {
        calendar.date(byAdding: .day, value: value, to: date) ?? date
    }

    static func addMonths(_ date: Date, _ value: Int) -> Date {
        calendar.date(byAdding: .month, value: value, to: date) ?? date
    }

    static func weekDays(from weekStart: Date) -> [Date] {
        (0..<7).map { addDays(weekStart, $0) }
    }

    /// 组合某天的日期与某个时间的时分
    static func combine(day: Date, time: Date) -> Date {
        let dayComponents = calendar.dateComponents([.year, .month, .day], from: day)
        let timeComponents = calendar.dateComponents([.hour, .minute], from: time)
        var components = DateComponents()
        components.year = dayComponents.year
        components.month = dayComponents.month
        components.day = dayComponents.day
        components.hour = timeComponents.hour
        components.minute = timeComponents.minute
        return calendar.date(from: components) ?? day
    }

    static func date(hour: Int, minute: Int, on day: Date) -> Date {
        var components = calendar.dateComponents([.year, .month, .day], from: day)
        components.hour = hour
        components.minute = minute
        return calendar.date(from: components) ?? day
    }

    // MARK: - 格式化

    private static func formatter(_ format: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "zh_CN")
        formatter.calendar = calendar
        formatter.dateFormat = format
        return formatter
    }

    static func time(_ date: Date) -> String {
        formatter("HH:mm").string(from: date)
    }

    static func timeRange(start: Date, end: Date) -> String {
        "\(time(start))-\(time(end))"
    }

    static func numericDate(_ date: Date) -> String {
        formatter("MM-dd").string(from: date)
    }

    static func shortDate(_ date: Date) -> String {
        formatter("M月d日").string(from: date)
    }

    static func fullDate(_ date: Date) -> String {
        formatter("yyyy年M月d日").string(from: date)
    }

    static func weekRangeText(start: Date) -> String {
        let end = addDays(start, 6)
        let sameYear = calendar.component(.year, from: start) == calendar.component(.year, from: end)
        if sameYear {
            return "\(formatter("yyyy年M月d日").string(from: start)) — \(formatter("M月d日").string(from: end))"
        }
        return "\(formatter("yyyy年M月d日").string(from: start)) — \(formatter("yyyy年M月d日").string(from: end))"
    }

    static let weekdayLabels = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"]

    static func weekdayLabel(_ date: Date) -> String {
        let weekday = calendar.component(.weekday, from: date)
        let index = (weekday + 5) % 7
        return weekdayLabels[index]
    }

    static func isToday(_ date: Date) -> Bool {
        calendar.isDateInToday(date)
    }

    static func isSameDay(_ lhs: Date, _ rhs: Date) -> Bool {
        calendar.isDate(lhs, inSameDayAs: rhs)
    }

    /// 今天且已过 18 点则顺延到下一个半点
    static func defaultStartTime(on day: Date) -> Date {
        let base = date(hour: 18, minute: 0, on: day)
        guard calendar.isDateInToday(day) else { return base }
        let now = Date()
        guard now > base else { return base }
        let hour = calendar.component(.hour, from: now)
        let minute = calendar.component(.minute, from: now)
        if minute < 30 {
            return date(hour: hour, minute: 30, on: day)
        }
        return date(hour: hour + 1, minute: 0, on: day)
    }
}

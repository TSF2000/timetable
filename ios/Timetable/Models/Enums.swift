import SwiftUI

// MARK: - 课次类型（原“课程类型”，与科目区分）

enum LessonKind: String, CaseIterable, Identifiable, Codable {
    case regular
    case review
    case trial

    var id: String { rawValue }

    var title: String {
        switch self {
        case .regular: return "正课"
        case .review: return "复习课"
        case .trial: return "试听课"
        }
    }

    var shortTitle: String {
        switch self {
        case .regular: return "正课"
        case .review: return "复习"
        case .trial: return "试听"
        }
    }

    var color: Color {
        switch self {
        case .regular: return Theme.colorRegular
        case .review: return Theme.colorReview
        case .trial: return Theme.colorTrial
        }
    }

    var tint: Color {
        switch self {
        case .regular: return Theme.tintRegular
        case .review: return Theme.tintReview
        case .trial: return Theme.tintTrial
        }
    }
}

// MARK: - 上课形式

enum LessonFormat: String, CaseIterable, Identifiable, Codable {
    case offline
    case online

    var id: String { rawValue }

    var title: String {
        switch self {
        case .offline: return "线下"
        case .online: return "线上"
        }
    }

    var icon: String {
        switch self {
        case .offline: return "mappin.circle"
        case .online: return "video"
        }
    }
}

// MARK: - 班型

enum ClassKind: String, CaseIterable, Identifiable, Codable {
    case oneOnOne
    case group

    var id: String { rawValue }

    var title: String {
        switch self {
        case .oneOnOne: return "一对一"
        case .group: return "班课"
        }
    }

    var icon: String {
        switch self {
        case .oneOnOne: return "person"
        case .group: return "person.2"
        }
    }
}

// MARK: - 阶段

enum Stage: String, CaseIterable, Identifiable, Codable {
    case junior1
    case junior2
    case junior3
    case senior1
    case senior2
    case senior3
    case ielts

    var id: String { rawValue }

    var title: String {
        switch self {
        case .junior1: return "初一"
        case .junior2: return "初二"
        case .junior3: return "初三"
        case .senior1: return "高一"
        case .senior2: return "高二"
        case .senior3: return "高三"
        case .ielts: return "雅思"
        }
    }
}

// MARK: - 科目

enum Subject: String, CaseIterable, Identifiable, Codable {
    case vocabulary
    case grammar
    case reading
    case speaking
    case writing

    var id: String { rawValue }

    var title: String {
        switch self {
        case .vocabulary: return "单词"
        case .grammar: return "语法"
        case .reading: return "阅读"
        case .speaking: return "听口"
        case .writing: return "写作"
        }
    }
}

// MARK: - 收款类型

enum PaymentKind: String, CaseIterable, Identifiable, Codable {
    case package
    case single

    var id: String { rawValue }

    var title: String {
        switch self {
        case .package: return "预收套餐"
        case .single: return "单次课"
        }
    }

    var icon: String {
        switch self {
        case .package: return "shippingbox"
        case .single: return "creditcard"
        }
    }
}

enum PaymentMethods {
    static let all = ["微信", "支付宝", "现金", "银行转账", "其他"]
}

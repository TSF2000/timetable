export const LESSON_KINDS = ['regular', 'review', 'trial'] as const;
export type LessonKind = (typeof LESSON_KINDS)[number];

export const SUBJECTS = ['vocabulary', 'grammar', 'reading', 'speaking', 'writing'] as const;
export type Subject = (typeof SUBJECTS)[number];

export const STAGES = ['junior1', 'junior2', 'junior3', 'senior1', 'senior2', 'senior3', 'ielts'] as const;
export type Stage = (typeof STAGES)[number];

export const LESSON_FORMATS = ['offline', 'online'] as const;
export type LessonFormat = (typeof LESSON_FORMATS)[number];

export const CLASS_KINDS = ['oneOnOne', 'group'] as const;
export type ClassKind = (typeof CLASS_KINDS)[number];

export const PAYMENT_KINDS = ['package', 'single'] as const;
export type PaymentKind = (typeof PAYMENT_KINDS)[number];

export const PAYMENT_METHODS = ['微信', '支付宝', '现金', '银行转账', '其他'] as const;

export const LESSON_KIND_LABELS: Record<LessonKind, string> = {
  regular: '正课',
  review: '复习课',
  trial: '试听课',
};

export const LESSON_KIND_SHORT_LABELS: Record<LessonKind, string> = {
  regular: '正课',
  review: '复习',
  trial: '试听',
};

export const SUBJECT_LABELS: Record<Subject, string> = {
  vocabulary: '单词',
  grammar: '语法',
  reading: '阅读',
  speaking: '听口',
  writing: '写作',
};

export const STAGE_LABELS: Record<Stage, string> = {
  junior1: '初一',
  junior2: '初二',
  junior3: '初三',
  senior1: '高一',
  senior2: '高二',
  senior3: '高三',
  ielts: '雅思',
};

export const FORMAT_LABELS: Record<LessonFormat, string> = {
  offline: '线下',
  online: '线上',
};

export const CLASS_KIND_LABELS: Record<ClassKind, string> = {
  oneOnOne: '一对一',
  group: '班课',
};

export const PAYMENT_KIND_LABELS: Record<PaymentKind, string> = {
  package: '预收套餐',
  single: '单次课',
};

/** 只有正课扣课时 */
export function deductsCredit(kind: LessonKind): boolean {
  return kind === 'regular';
}

/** 课次类型对应的 Tailwind 颜色类 */
export const LESSON_KIND_COLORS: Record<LessonKind, { accent: string; soft: string; text: string }> = {
  regular: { accent: 'bg-teal-500', soft: 'bg-teal-50 border-teal-200', text: 'text-teal-700' },
  review: { accent: 'bg-violet-500', soft: 'bg-violet-50 border-violet-200', text: 'text-violet-700' },
  trial: { accent: 'bg-amber-500', soft: 'bg-amber-50 border-amber-200', text: 'text-amber-700' },
};

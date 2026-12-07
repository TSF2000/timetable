import {
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  SUBJECT_LABELS,
  type ClassKind,
  type LessonFormat,
  type Subject,
} from './enums';

/** 套餐按每节 2 小时计价 */
export const HOURS_PER_LESSON = 2;

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

/** 时长（小时），支持 0.5、1、1.5、2 等 */
export function hoursBetween(startAt: Date | string, endAt: Date | string): number {
  const diff = new Date(endAt).getTime() - new Date(startAt).getTime();
  return diff > 0 ? diff / 3_600_000 : 0;
}

export function hoursBetweenTimes(startTime: string, endTime: string): number {
  const [startHour, startMinute] = startTime.split(':').map(Number);
  const [endHour, endMinute] = endTime.split(':').map(Number);
  const diff = endHour * 60 + endMinute - (startHour * 60 + startMinute);
  return diff > 0 ? diff / 60 : 0;
}

export function lessonAmount(pricePerHour: number, startAt: Date | string, endAt: Date | string): number {
  return roundMoney(pricePerHour * hoursBetween(startAt, endAt));
}

export function packageAmount(lessonCount: number, pricePerHour: number): number {
  return roundMoney(lessonCount * HOURS_PER_LESSON * pricePerHour);
}

/** 学生价目表条目：format/classKind 为空表示更宽泛的匹配层级 */
export interface PriceRule {
  subject: Subject;
  format?: LessonFormat | null;
  classKind?: ClassKind | null;
  price: number;
}

export function priceRuleKey(rule: Pick<PriceRule, 'subject' | 'format' | 'classKind'>): string {
  return `${rule.subject}|${rule.format ?? ''}|${rule.classKind ?? ''}`;
}

/**
 * 时薪匹配顺序：
 * 1. 科目 + 形式 + 班型（完全匹配）
 * 2. 科目 + 形式
 * 3. 科目
 * 4. 学生默认时薪
 */
export function resolveUnitPrice(
  defaultPrice: number,
  rules: PriceRule[],
  subject: Subject,
  format: LessonFormat,
  classKind: ClassKind,
): number {
  const exact = rules.find(
    (rule) => rule.subject === subject && rule.format === format && rule.classKind === classKind,
  );
  if (exact) return exact.price;

  const subjectFormat = rules.find(
    (rule) => rule.subject === subject && rule.format === format && !rule.classKind,
  );
  if (subjectFormat) return subjectFormat.price;

  const subjectOnly = rules.find(
    (rule) => rule.subject === subject && !rule.format && !rule.classKind,
  );
  if (subjectOnly) return subjectOnly.price;

  return defaultPrice;
}

export function courseTypeLabel(subject: Subject, format: LessonFormat, classKind: ClassKind): string {
  return `${SUBJECT_LABELS[subject]} · ${FORMAT_LABELS[format]} · ${CLASS_KIND_LABELS[classKind]}`;
}

export function courseTypeKey(subject: Subject, format: LessonFormat, classKind: ClassKind): string {
  return `${subject}|${format}|${classKind}`;
}

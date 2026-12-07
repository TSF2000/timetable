import { formatLocalDate, formatLocalTime } from '@timetable/shared';
import type { LessonWithStudents } from './services/lessonService.js';
import type { Payment, Student } from '@prisma/client';

export function serializeLesson(lesson: LessonWithStudents, tz: string) {
  const names = lesson.students.map((s) => s.student.name).filter(Boolean);
  const studentSummary =
    names.length === 0
      ? '未选学生'
      : names.length <= 2
        ? names.join('、')
        : `${names.slice(0, 2).join('、')} +${names.length - 2}`;

  return {
    id: lesson.id,
    seriesId: lesson.seriesId,
    kind: lesson.kind,
    subject: lesson.subject,
    stage: lesson.stage,
    format: lesson.format,
    classKind: lesson.classKind,
    startAt: lesson.startAt.toISOString(),
    endAt: lesson.endAt.toISOString(),
    date: formatLocalDate(lesson.startAt, tz),
    startTime: formatLocalTime(lesson.startAt, tz),
    endTime: formatLocalTime(lesson.endAt, tz),
    isCompleted: lesson.isCompleted,
    completedAt: lesson.completedAt?.toISOString() ?? null,
    reminderEnabled: lesson.reminderEnabled,
    reminderMinutes: lesson.reminderMinutes,
    studentSummary,
    students: lesson.students.map((row) => ({
      id: row.studentId,
      name: row.student.name,
      stage: row.student.stage,
      pricePerLesson: Number(row.student.pricePerLesson),
      order: row.order,
      consumedPaymentId: row.consumedPaymentId,
    })),
  };
}

export function serializeStudent(student: Student, stats: StudentStats) {
  return {
    id: student.id,
    name: student.name,
    stage: student.stage,
    note: student.note,
    pricePerLesson: Number(student.pricePerLesson),
    paymentMethod: student.paymentMethod,
    createdAt: student.createdAt.toISOString(),
    remainingLessons: stats.remainingLessons,
    completedCount: stats.completedCount,
    billableCount: stats.billableCount,
    totalReceived: stats.totalReceived,
    totalDue: stats.totalDue,
    outstanding: stats.outstanding,
  };
}

export function serializePayment(payment: Payment) {
  return {
    id: payment.id,
    studentId: payment.studentId,
    kind: payment.kind,
    amount: Number(payment.amount),
    lessonCount: payment.lessonCount,
    remainingLessons: payment.remainingLessons,
    date: payment.paidAt.toISOString(),
    paymentMethod: payment.paymentMethod,
    note: payment.note,
    createdAt: payment.createdAt.toISOString(),
  };
}

export interface StudentStats {
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalReceived: number;
  totalDue: number;
  outstanding: number;
}

export function computeStats(pricePerLesson: number, raw: {
  remaining: number | null;
  completed: number;
  billable: number;
  received: number | null;
}): StudentStats {
  const remainingLessons = raw.remaining ?? 0;
  const totalReceived = raw.received ?? 0;
  const totalDue = raw.billable * pricePerLesson;
  return {
    remainingLessons,
    completedCount: raw.completed,
    billableCount: raw.billable,
    totalReceived,
    totalDue,
    outstanding: Math.max(0, Math.round((totalDue - totalReceived) * 100) / 100),
  };
}

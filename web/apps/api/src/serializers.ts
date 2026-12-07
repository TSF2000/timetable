import { formatLocalDate, formatLocalTime } from '@timetable/shared';
import type { ClassKind, LessonFormat, LessonKind, Payment, Student, StudentPrice, Subject } from '@prisma/client';
import type { LessonWithStudents } from './services/lessonService.js';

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
      style: row.student.style,
      price: Number(row.price),
      order: row.order,
      consumedPaymentId: row.consumedPaymentId,
    })),
  };
}

export function serializeStudentPrice(price: StudentPrice) {
  return {
    subject: price.subject,
    format: price.format,
    classKind: price.classKind,
    price: Number(price.price),
  };
}

export function serializeStudent(student: Student, stats: StudentStats, prices: StudentPrice[] = []) {
  return {
    id: student.id,
    name: student.name,
    stage: student.stage,
    note: student.note,
    pricePerHour: Number(student.pricePerHour),
    paymentMethod: student.paymentMethod,
    style: student.style,
    createdAt: student.createdAt.toISOString(),
    prices: prices.map(serializeStudentPrice),
    remainingLessons: stats.remainingLessons,
    completedCount: stats.completedCount,
    billableCount: stats.billableCount,
    totalReceived: stats.totalReceived,
    totalDue: stats.totalDue,
    outstanding: stats.outstanding,
    types: stats.types,
  };
}

export function serializePayment(payment: Payment) {
  return {
    id: payment.id,
    studentId: payment.studentId,
    kind: payment.kind,
    subject: payment.subject,
    format: payment.format,
    classKind: payment.classKind,
    unitPrice: Number(payment.unitPrice),
    amount: Number(payment.amount),
    lessonCount: payment.lessonCount,
    remainingLessons: payment.remainingLessons,
    date: payment.paidAt.toISOString(),
    paymentMethod: payment.paymentMethod,
    note: payment.note,
    createdAt: payment.createdAt.toISOString(),
  };
}

export interface CourseTypeAggregate {
  subject: Subject;
  format: LessonFormat;
  classKind: ClassKind;
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalDue: number;
  totalReceived: number;
}

export interface CourseTypeStats extends CourseTypeAggregate {
  outstanding: number;
}

export interface StudentStats {
  remainingLessons: number;
  completedCount: number;
  billableCount: number;
  totalReceived: number;
  totalDue: number;
  outstanding: number;
  types: CourseTypeStats[];
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeStats(aggregates: CourseTypeAggregate[]): StudentStats {
  const types = aggregates.map((row) => ({
    ...row,
    outstanding: round2(Math.max(0, row.totalDue - row.totalReceived)),
  }));

  const totals = types.reduce(
    (acc, row) => {
      acc.remainingLessons += row.remainingLessons;
      acc.completedCount += row.completedCount;
      acc.billableCount += row.billableCount;
      acc.totalDue = round2(acc.totalDue + row.totalDue);
      acc.totalReceived = round2(acc.totalReceived + row.totalReceived);
      acc.outstanding = round2(acc.outstanding + row.outstanding);
      return acc;
    },
    {
      remainingLessons: 0,
      completedCount: 0,
      billableCount: 0,
      totalDue: 0,
      totalReceived: 0,
      outstanding: 0,
    },
  );

  return { ...totals, types };
}

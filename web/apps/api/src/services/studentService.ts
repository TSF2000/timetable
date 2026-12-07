import type { Stage, Student, StudentPrice } from '@prisma/client';
import { courseTypeKey, hoursBetween, roundMoney } from '@timetable/shared';
import { prisma } from '../db.js';
import { notFound } from '../errors.js';
import {
  computeStats,
  serializeLesson,
  serializePayment,
  serializeStudent,
  type CourseTypeAggregate,
  type StudentStats,
} from '../serializers.js';
import { lessonInclude } from './lessonService.js';

export async function fetchStudentPrices(studentId: string): Promise<StudentPrice[]> {
  return prisma.studentPrice.findMany({ where: { studentId } });
}

export async function fetchPricesByStudent(studentIds: string[]): Promise<Map<string, StudentPrice[]>> {
  if (studentIds.length === 0) return new Map();
  const rows = await prisma.studentPrice.findMany({ where: { studentId: { in: studentIds } } });
  const map = new Map<string, StudentPrice[]>();
  for (const row of rows) {
    const list = map.get(row.studentId) ?? [];
    list.push(row);
    map.set(row.studentId, list);
  }
  return map;
}

export async function getStudentStats(
  userId: bigint,
  student: Student,
  prices: StudentPrice[] = [],
): Promise<StudentStats> {
  const [payments, lessonRows] = await Promise.all([
    prisma.payment.findMany({
      where: { userId, studentId: student.id },
      select: {
        kind: true,
        subject: true,
        format: true,
        classKind: true,
        amount: true,
        remainingLessons: true,
      },
    }),
    prisma.lessonStudent.findMany({
      where: { studentId: student.id, lesson: { userId, isCompleted: true } },
      select: {
        price: true,
        lesson: {
          select: { kind: true, subject: true, format: true, classKind: true, startAt: true, endAt: true },
        },
      },
    }),
  ]);

  const aggregates = new Map<string, CourseTypeAggregate>();
  const ensure = (
    subject: CourseTypeAggregate['subject'],
    format: CourseTypeAggregate['format'],
    classKind: CourseTypeAggregate['classKind'],
  ): CourseTypeAggregate => {
    const key = courseTypeKey(subject, format, classKind);
    let row = aggregates.get(key);
    if (!row) {
      row = {
        subject,
        format,
        classKind,
        remainingLessons: 0,
        completedCount: 0,
        billableCount: 0,
        totalDue: 0,
        totalReceived: 0,
      };
      aggregates.set(key, row);
    }
    return row;
  };

  for (const payment of payments) {
    const row = ensure(payment.subject, payment.format, payment.classKind);
    row.totalReceived += Number(payment.amount);
    if (payment.kind === 'package') row.remainingLessons += payment.remainingLessons;
  }

  for (const entry of lessonRows) {
    const row = ensure(entry.lesson.subject, entry.lesson.format, entry.lesson.classKind);
    row.completedCount += 1;
    if (entry.lesson.kind === 'regular') {
      row.billableCount += 1;
      row.totalDue = roundMoney(
        row.totalDue + Number(entry.price) * hoursBetween(entry.lesson.startAt, entry.lesson.endAt),
      );
    }
  }

  // 价目表中已指定完整课程类型的条目也列入详情，便于核对
  for (const price of prices) {
    if (price.format && price.classKind) ensure(price.subject, price.format, price.classKind);
  }

  return computeStats(
    [...aggregates.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, row]) => row),
  );
}

export async function listStudents(userId: bigint, filters: { q?: string; stage?: Stage }) {
  const students = await prisma.student.findMany({
    where: {
      userId,
      stage: filters.stage,
      name: filters.q ? { contains: filters.q } : undefined,
    },
    orderBy: { createdAt: 'asc' },
  });
  const pricesByStudent = await fetchPricesByStudent(students.map((student) => student.id));
  return Promise.all(
    students.map(async (student) => {
      const prices = pricesByStudent.get(student.id) ?? [];
      return serializeStudent(student, await getStudentStats(userId, student, prices), prices);
    }),
  );
}

export async function getStudentDetail(userId: bigint, tz: string, studentId: string) {
  const student = await prisma.student.findFirst({ where: { id: studentId, userId } });
  if (!student) throw notFound('学生不存在');

  const [prices, payments, lessons] = await Promise.all([
    fetchStudentPrices(student.id),
    prisma.payment.findMany({ where: { userId, studentId }, orderBy: { paidAt: 'desc' } }),
    prisma.lesson.findMany({
      where: { userId, students: { some: { studentId } } },
      include: lessonInclude,
      orderBy: { startAt: 'desc' },
      take: 50,
    }),
  ]);

  return {
    student: serializeStudent(student, await getStudentStats(userId, student, prices), prices),
    payments: payments.map(serializePayment),
    lessons: lessons.map((lesson) => serializeLesson(lesson, tz)),
  };
}

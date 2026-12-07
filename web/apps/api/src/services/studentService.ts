import type { Stage, Student } from '@prisma/client';
import { prisma } from '../db.js';
import { notFound } from '../errors.js';
import { computeStats, serializeLesson, serializePayment, serializeStudent, type StudentStats } from '../serializers.js';
import { lessonInclude } from './lessonService.js';

export async function getStudentStats(userId: bigint, student: Student): Promise<StudentStats> {
  const [packageSum, completed, billable, paymentSum] = await Promise.all([
    prisma.payment.aggregate({
      where: { userId, studentId: student.id, kind: 'package' },
      _sum: { remainingLessons: true },
    }),
    prisma.lessonStudent.count({
      where: { studentId: student.id, lesson: { userId, isCompleted: true } },
    }),
    prisma.lessonStudent.count({
      where: { studentId: student.id, lesson: { userId, isCompleted: true, kind: 'regular' } },
    }),
    prisma.payment.aggregate({
      where: { userId, studentId: student.id },
      _sum: { amount: true },
    }),
  ]);

  return computeStats(Number(student.pricePerLesson), {
    remaining: packageSum._sum.remainingLessons,
    completed,
    billable,
    received: paymentSum._sum.amount ? Number(paymentSum._sum.amount) : null,
  });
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
  return Promise.all(
    students.map(async (student) => serializeStudent(student, await getStudentStats(userId, student))),
  );
}

export async function getStudentDetail(userId: bigint, tz: string, studentId: string) {
  const student = await prisma.student.findFirst({ where: { id: studentId, userId } });
  if (!student) throw notFound('学生不存在');

  const [stats, payments, lessons] = await Promise.all([
    getStudentStats(userId, student),
    prisma.payment.findMany({ where: { userId, studentId }, orderBy: { paidAt: 'desc' } }),
    prisma.lesson.findMany({
      where: { userId, students: { some: { studentId } } },
      include: lessonInclude,
      orderBy: { startAt: 'desc' },
      take: 50,
    }),
  ]);

  return {
    student: serializeStudent(student, stats),
    payments: payments.map(serializePayment),
    lessons: lessons.map((lesson) => serializeLesson(lesson, tz)),
  };
}

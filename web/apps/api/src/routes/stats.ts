import type { FastifyInstance } from 'fastify';
import { localRangeToUtc, statsQuerySchema } from '@timetable/shared';
import { prisma } from '../db.js';
import { getUser } from '../auth.js';
import { parseOrThrow } from '../errors.js';
import type { LessonKind } from '@prisma/client';

export async function statsRoutes(app: FastifyInstance) {
  app.get('/api/stats', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const input = parseOrThrow(statsQuerySchema.safeParse(request.query));
    const range = localRangeToUtc(input.from, input.to, user.timezone);

    const lessonWhere = {
      userId: user.id,
      isCompleted: true,
      startAt: { gte: range.from, lt: range.to },
      stage: input.stage,
      subject: input.subject,
      kind: input.kind,
      format: input.format,
      classKind: input.classKind,
      students: input.studentId ? { some: { studentId: input.studentId } } : undefined,
    };

    const paymentWhere = {
      userId: user.id,
      paidAt: { gte: range.from, lt: range.to },
      studentId: input.studentId,
      student: input.stage ? { stage: input.stage } : undefined,
    };

    const [lessons, paymentSum, paymentGroups, students] = await Promise.all([
      prisma.lesson.findMany({
        where: lessonWhere,
        select: { kind: true, students: { select: { studentId: true } } },
      }),
      prisma.payment.aggregate({ where: paymentWhere, _sum: { amount: true } }),
      prisma.payment.groupBy({ by: ['studentId'], where: paymentWhere, _sum: { amount: true } }),
      prisma.student.findMany({ where: { userId: user.id }, select: { id: true, name: true } }),
    ]);

    const kindCounts: Record<LessonKind, number> = { regular: 0, review: 0, trial: 0 };
    for (const lesson of lessons) kindCounts[lesson.kind] += 1;

    const studentNames = new Map(students.map((s) => [s.id, s.name]));
    const paymentByStudent = new Map(
      paymentGroups.map((group) => [group.studentId, Number(group._sum.amount ?? 0)]),
    );

    const byStudentMap = new Map<
      string,
      { studentId: string; name: string; total: number; regular: number; review: number; trial: number; paymentTotal: number }
    >();
    const ensure = (studentId: string) => {
      let row = byStudentMap.get(studentId);
      if (!row) {
        row = {
          studentId,
          name: studentNames.get(studentId) ?? '未知学生',
          total: 0,
          regular: 0,
          review: 0,
          trial: 0,
          paymentTotal: paymentByStudent.get(studentId) ?? 0,
        };
        byStudentMap.set(studentId, row);
      }
      return row;
    };

    for (const lesson of lessons) {
      for (const participant of lesson.students) {
        const row = ensure(participant.studentId);
        row.total += 1;
        row[lesson.kind] += 1;
      }
    }
    for (const [studentId, amount] of paymentByStudent) {
      ensure(studentId).paymentTotal = amount;
    }

    return {
      range: { from: input.from, to: input.to },
      lessons: {
        total: lessons.length,
        regular: kindCounts.regular,
        review: kindCounts.review,
        trial: kindCounts.trial,
      },
      payments: { total: Number(paymentSum._sum.amount ?? 0) },
      byStudent: [...byStudentMap.values()].sort((a, b) => b.total - a.total),
    };
  });
}

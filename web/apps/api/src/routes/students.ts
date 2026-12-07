import type { FastifyInstance } from 'fastify';
import { STAGES, studentCreateSchema, studentUpdateSchema, type Stage } from '@timetable/shared';
import { prisma } from '../db.js';
import { getUser } from '../auth.js';
import { AppError, notFound, parseOrThrow } from '../errors.js';
import { getStudentDetail, getStudentStats, listStudents } from '../services/studentService.js';
import { serializeStudent } from '../serializers.js';

export async function studentRoutes(app: FastifyInstance) {
  app.get('/api/students', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const query = request.query as { q?: string; stage?: string };
    if (query.stage && !STAGES.includes(query.stage as Stage)) {
      throw new AppError(422, 'VALIDATION_ERROR', '阶段参数不合法');
    }
    const students = await listStudents(user.id, { q: query.q?.trim(), stage: query.stage as Stage | undefined });
    return { students };
  });

  app.post('/api/students', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const input = parseOrThrow(studentCreateSchema.safeParse(request.body));
    const student = await prisma.student.create({
      data: {
        userId: user.id,
        name: input.name,
        stage: input.stage,
        note: input.note ?? '',
        pricePerLesson: input.pricePerLesson ?? 0,
        paymentMethod: input.paymentMethod ?? '微信',
      },
    });
    const stats = await getStudentStats(user.id, student);
    return reply.status(201).send({ student: serializeStudent(student, stats) });
  });

  app.get('/api/students/:id', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    return getStudentDetail(user.id, user.timezone, id);
  });

  app.patch('/api/students/:id', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const input = parseOrThrow(studentUpdateSchema.safeParse(request.body));
    const existing = await prisma.student.findFirst({ where: { id, userId: user.id } });
    if (!existing) throw notFound('学生不存在');
    const student = await prisma.student.update({
      where: { id },
      data: {
        name: input.name,
        stage: input.stage,
        note: input.note,
        pricePerLesson: input.pricePerLesson,
        paymentMethod: input.paymentMethod,
      },
    });
    const stats = await getStudentStats(user.id, student);
    return { student: serializeStudent(student, stats) };
  });

  app.delete('/api/students/:id', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const student = await prisma.student.findFirst({ where: { id, userId: user.id } });
    if (!student) throw notFound('学生不存在');

    const participations = await prisma.lessonStudent.findMany({ where: { studentId: id }, select: { lessonId: true } });
    const lessonIds = [...new Set(participations.map((p) => p.lessonId))];

    await prisma.$transaction(async (tx) => {
      await tx.student.delete({ where: { id } });

      if (lessonIds.length > 0) {
        const remaining = await tx.lesson.findMany({
          where: { id: { in: lessonIds } },
          select: { id: true, _count: { select: { students: true } } },
        });
        const emptyIds = remaining.filter((l) => l._count.students === 0).map((l) => l.id);
        if (emptyIds.length > 0) {
          await tx.reminderJob.deleteMany({ where: { lessonId: { in: emptyIds } } });
          await tx.lesson.deleteMany({ where: { id: { in: emptyIds } } });
        }
      }

      // 清理没有任何课程的系列
      await tx.$executeRaw`
        DELETE s FROM lesson_series s
        LEFT JOIN lessons l ON l.series_id = s.id
        WHERE s.user_id = ${user.id} AND l.id IS NULL`;
    });

    return reply.status(204).send();
  });
}

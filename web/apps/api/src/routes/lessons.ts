import type { FastifyInstance } from 'fastify';
import {
  completeLessonSchema,
  lessonCreateSchema,
  lessonUpdateSchema,
  localRangeToUtc,
  todayISO,
  weekStartISO,
} from '@timetable/shared';
import { prisma } from '../db.js';
import { getUser } from '../auth.js';
import { AppError, notFound, parseOrThrow } from '../errors.js';
import {
  createLessons,
  deleteLesson,
  lessonInclude,
  setLessonCompleted,
  updateLesson,
} from '../services/lessonService.js';
import { serializeLesson } from '../serializers.js';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

export async function lessonRoutes(app: FastifyInstance) {
  app.get('/api/lessons', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const query = request.query as { from?: string; to?: string };
    const today = todayISO(user.timezone);
    const from = query.from ?? weekStartISO(today, user.timezone);
    const to = query.to ?? today;
    if (!dateRe.test(from) || !dateRe.test(to)) {
      throw new AppError(422, 'VALIDATION_ERROR', '日期格式应为 YYYY-MM-DD');
    }
    const range = localRangeToUtc(from, to, user.timezone);
    const lessons = await prisma.lesson.findMany({
      where: { userId: user.id, startAt: { gte: range.from, lt: range.to } },
      include: lessonInclude,
      orderBy: { startAt: 'asc' },
    });
    return { lessons: lessons.map((lesson) => serializeLesson(lesson, user.timezone)), from, to };
  });

  app.post('/api/lessons', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const input = parseOrThrow(lessonCreateSchema.safeParse(request.body));
    const result = await createLessons(user.id, user.timezone, input);
    const lessons = await prisma.lesson.findMany({
      where: { userId: user.id, id: { in: result.ids } },
      include: lessonInclude,
      orderBy: { startAt: 'asc' },
    });
    return reply.status(201).send({
      lessons: lessons.map((lesson) => serializeLesson(lesson, user.timezone)),
      seriesId: result.seriesId,
    });
  });

  app.patch('/api/lessons/:id', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const input = parseOrThrow(lessonUpdateSchema.safeParse({ ...(request.body as object), scope: (request.query as { scope?: string }).scope ?? (request.body as { scope?: string })?.scope }));
    const exists = await prisma.lesson.findFirst({ where: { id, userId: user.id } });
    if (!exists) throw notFound('课程不存在');
    await updateLesson(user.id, user.timezone, id, input);
    const lesson = await prisma.lesson.findFirstOrThrow({ where: { id }, include: lessonInclude });
    return { lesson: serializeLesson(lesson, user.timezone) };
  });

  app.delete('/api/lessons/:id', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const scope = (request.query as { scope?: string }).scope === 'future' ? 'future' : 'single';
    await deleteLesson(user.id, user.timezone, id, scope);
    return reply.status(204).send();
  });

  app.post('/api/lessons/:id/complete', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const input = parseOrThrow(completeLessonSchema.safeParse(request.body));
    const exists = await prisma.lesson.findFirst({ where: { id, userId: user.id } });
    if (!exists) throw notFound('课程不存在');
    await setLessonCompleted(user.id, id, input.completed);
    const lesson = await prisma.lesson.findFirstOrThrow({ where: { id }, include: lessonInclude });
    return { lesson: serializeLesson(lesson, user.timezone) };
  });
}

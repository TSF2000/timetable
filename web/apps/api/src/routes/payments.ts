import type { FastifyInstance } from 'fastify';
import { localRangeToUtc, paymentCreateSchema } from '@timetable/shared';
import { prisma } from '../db.js';
import { getUser } from '../auth.js';
import { AppError, notFound, parseOrThrow } from '../errors.js';
import { serializePayment } from '../serializers.js';

const dateRe = /^\d{4}-\d{2}-\d{2}$/;

export async function paymentRoutes(app: FastifyInstance) {
  app.get('/api/payments', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const query = request.query as { studentId?: string; from?: string; to?: string; limit?: string };
    const limit = Math.min(Math.max(Number(query.limit ?? 100) || 100, 1), 500);

    let paidAt: { gte?: Date; lt?: Date } | undefined;
    if (query.from || query.to) {
      if (!query.from || !query.to || !dateRe.test(query.from) || !dateRe.test(query.to)) {
        throw new AppError(422, 'VALIDATION_ERROR', '收款查询需要同时提供合法的 from 和 to');
      }
      const range = localRangeToUtc(query.from, query.to, user.timezone);
      paidAt = { gte: range.from, lt: range.to };
    }

    const payments = await prisma.payment.findMany({
      where: { userId: user.id, studentId: query.studentId, paidAt },
      include: { student: { select: { name: true } } },
      orderBy: { paidAt: 'desc' },
      take: limit,
    });

    return {
      payments: payments.map((payment) => ({
        ...serializePayment(payment),
        studentName: payment.student.name,
      })),
    };
  });

  app.post('/api/payments', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const input = parseOrThrow(paymentCreateSchema.safeParse(request.body));
    const student = await prisma.student.findFirst({ where: { id: input.studentId, userId: user.id } });
    if (!student) throw notFound('学生不存在');

    const isPackage = input.kind === 'package';
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        studentId: input.studentId,
        kind: input.kind,
        amount: input.amount,
        lessonCount: isPackage ? input.lessonCount : 0,
        remainingLessons: isPackage ? input.lessonCount : 0,
        paidAt: new Date(input.date),
        paymentMethod: input.paymentMethod ?? '',
        note: input.note ?? '',
      },
    });
    return reply.status(201).send({ payment: serializePayment(payment) });
  });

  app.delete('/api/payments/:id', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const payment = await prisma.payment.findFirst({ where: { id, userId: user.id } });
    if (!payment) throw notFound('收款记录不存在');
    if (payment.kind === 'package' && payment.remainingLessons < payment.lessonCount) {
      throw new AppError(409, 'PAYMENT_IN_USE', '该套餐已扣过课时，请先取消对应课程的“已上”再删除');
    }
    await prisma.payment.delete({ where: { id } });
    return reply.status(204).send();
  });
}

import type { FastifyInstance } from 'fastify';
import {
  localRangeToUtc,
  packageAmount,
  paymentCreateSchema,
  paymentUpdateSchema,
  roundMoney,
} from '@timetable/shared';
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
    const lessonCount = isPackage ? input.lessonCount : 1;
    const unitPrice = roundMoney(input.unitPrice);
    const amount = isPackage ? packageAmount(lessonCount, unitPrice) : roundMoney(input.amount ?? 0);
    const payment = await prisma.payment.create({
      data: {
        userId: user.id,
        studentId: input.studentId,
        kind: input.kind,
        subject: input.subject,
        format: input.format,
        classKind: input.classKind,
        unitPrice,
        amount,
        lessonCount,
        remainingLessons: isPackage ? lessonCount : 0,
        paidAt: new Date(input.date),
        paymentMethod: input.paymentMethod ?? '',
        note: input.note ?? '',
      },
    });
    return reply.status(201).send({ payment: serializePayment(payment) });
  });

  app.patch('/api/payments/:id', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const { id } = request.params as { id: string };
    const input = parseOrThrow(paymentUpdateSchema.safeParse(request.body));
    const payment = await prisma.payment.findFirst({ where: { id, userId: user.id } });
    if (!payment) throw notFound('收款记录不存在');

    const unitPrice = roundMoney(input.unitPrice ?? Number(payment.unitPrice));

    if (payment.kind === 'package') {
      const consumed = payment.lessonCount - payment.remainingLessons;
      if (consumed > 0) {
        const typeChanged =
          (input.subject !== undefined && input.subject !== payment.subject) ||
          (input.format !== undefined && input.format !== payment.format) ||
          (input.classKind !== undefined && input.classKind !== payment.classKind) ||
          (input.lessonCount !== undefined && input.lessonCount !== payment.lessonCount);
        if (typeChanged) {
          throw new AppError(409, 'PAYMENT_IN_USE', '该套餐已扣过课时，不能修改课程类型或课时数');
        }
      }
      const lessonCount = input.lessonCount ?? payment.lessonCount;
      if (lessonCount < 1) {
        throw new AppError(422, 'VALIDATION_ERROR', '套餐课时数必须大于 0');
      }
      if (lessonCount < consumed) {
        throw new AppError(409, 'PAYMENT_IN_USE', '课时数不能少于已扣课时');
      }
      const updated = await prisma.payment.update({
        where: { id },
        data: {
          subject: input.subject,
          format: input.format,
          classKind: input.classKind,
          unitPrice,
          amount: packageAmount(lessonCount, unitPrice),
          lessonCount,
          remainingLessons: lessonCount - consumed,
          paidAt: input.date ? new Date(input.date) : undefined,
          paymentMethod: input.paymentMethod,
          note: input.note,
        },
      });
      return { payment: serializePayment(updated) };
    }

    const updated = await prisma.payment.update({
      where: { id },
      data: {
        subject: input.subject,
        format: input.format,
        classKind: input.classKind,
        unitPrice,
        amount: input.amount !== undefined ? roundMoney(input.amount) : undefined,
        lessonCount: 1,
        remainingLessons: 0,
        paidAt: input.date ? new Date(input.date) : undefined,
        paymentMethod: input.paymentMethod,
        note: input.note,
      },
    });
    return { payment: serializePayment(updated) };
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

import type { FastifyInstance } from 'fastify';
import { Prisma } from '@prisma/client';
import { changePasswordSchema, loginSchema, updateMeSchema } from '@timetable/shared';
import { prisma } from '../db.js';
import { AppError, parseOrThrow } from '../errors.js';
import {
  clearSessionCookie,
  createSession,
  getUser,
  hashPassword,
  serializeUser,
  toSafeUser,
  verifyPassword,
} from '../auth.js';

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/login', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const input = parseOrThrow(loginSchema.safeParse(request.body));
    const user = await prisma.user.findUnique({ where: { username: input.username } });
    if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
      request.log.warn({ user: input.username, ip: request.ip }, '登录失败');
      throw new AppError(401, 'INVALID_CREDENTIALS', '账号或密码不正确');
    }
    await createSession(request, reply, user.id);
    request.log.info({ user: input.username, ip: request.ip }, '登录成功');
    return { user: serializeUser(toSafeUser(user)) };
  });

  app.post('/api/auth/logout', { preHandler: app.requireAuth }, async (request, reply) => {
    if (request.sessionId) {
      await prisma.session.deleteMany({ where: { id: request.sessionId } });
    }
    clearSessionCookie(reply);
    return reply.status(204).send();
  });

  app.get('/api/auth/me', { preHandler: app.requireAuth }, async (request) => {
    return { user: serializeUser(getUser(request)) };
  });

  app.patch('/api/auth/me', { preHandler: app.requireAuth }, async (request) => {
    const input = parseOrThrow(updateMeSchema.safeParse(request.body));
    const user = getUser(request);

    const data: Prisma.UserUpdateInput = {
      displayName: input.displayName,
      timezone: input.timezone,
      defaultReminderMinutes: input.defaultReminderMinutes,
    };

    if (input.email !== undefined) {
      const email = input.email === '' ? null : input.email;
      if (email) {
        const exists = await prisma.user.findUnique({ where: { email } });
        if (exists && exists.id !== user.id) {
          throw new AppError(409, 'EMAIL_TAKEN', '该邮箱已被使用');
        }
      }
      data.email = email;
    }

    try {
      const updated = await prisma.user.update({ where: { id: user.id }, data });
      return { user: serializeUser(toSafeUser(updated)) };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'EMAIL_TAKEN', '该邮箱已被使用');
      }
      throw error;
    }
  });

  app.post('/api/auth/password', { preHandler: app.requireAuth }, async (request, reply) => {
    const input = parseOrThrow(changePasswordSchema.safeParse(request.body));
    const current = getUser(request);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppError(422, 'PASSWORD_INCORRECT', '当前密码不正确');
    }
    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false },
      }),
      prisma.session.deleteMany({ where: { userId: user.id, NOT: { id: request.sessionId ?? '' } } }),
    ]);
    request.log.info({ user: user.username, ip: request.ip }, '修改密码');
    return reply.status(204).send();
  });
}

import type { FastifyInstance } from 'fastify';
import {
  changePasswordSchema,
  loginSchema,
  registerSchema,
  updateMeSchema,
} from '@timetable/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { AppError, parseOrThrow } from '../errors.js';
import {
  clearSessionCookie,
  createSession,
  getUser,
  hashPassword,
  toSafeUser,
  verifyPassword,
  type SafeUser,
} from '../auth.js';

function serializeUser(user: SafeUser) {
  return {
    id: Number(user.id),
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    timezone: user.timezone,
    defaultReminderMinutes: user.defaultReminderMinutes,
  };
}

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/register', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    if (env.REGISTRATION_MODE === 'closed') {
      throw new AppError(403, 'REGISTRATION_CLOSED', '当前未开放注册');
    }
    const input = parseOrThrow(registerSchema.safeParse(request.body));
    if (env.REGISTRATION_MODE === 'invite' && input.inviteCode !== env.REGISTRATION_INVITE_CODE) {
      throw new AppError(403, 'INVITE_CODE_INVALID', '邀请码不正确');
    }

    const exists = await prisma.user.findUnique({ where: { email: input.email } });
    if (exists) throw new AppError(409, 'EMAIL_TAKEN', '该邮箱已注册');

    const userCount = await prisma.user.count();
    const user = await prisma.user.create({
      data: {
        email: input.email,
        passwordHash: await hashPassword(input.password),
        displayName: input.displayName || input.email.split('@')[0],
        role: userCount === 0 ? 'admin' : 'teacher',
        timezone: env.TZ,
      },
    });
    await createSession(request, reply, user.id);
    return reply.status(201).send({ user: serializeUser(toSafeUser(user)) });
  });

  app.post('/api/auth/login', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (request, reply) => {
    const input = parseOrThrow(loginSchema.safeParse(request.body));
    const user = await prisma.user.findUnique({ where: { email: input.email } });
    if (!user || !(await verifyPassword(user.passwordHash, input.password))) {
      throw new AppError(401, 'INVALID_CREDENTIALS', '邮箱或密码不正确');
    }
    await createSession(request, reply, user.id);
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
    const updated = await prisma.user.update({
      where: { id: user.id },
      data: {
        displayName: input.displayName,
        timezone: input.timezone,
        defaultReminderMinutes: input.defaultReminderMinutes,
      },
    });
    return { user: serializeUser(toSafeUser(updated)) };
  });

  app.post('/api/auth/password', { preHandler: app.requireAuth }, async (request, reply) => {
    const input = parseOrThrow(changePasswordSchema.safeParse(request.body));
    const current = getUser(request);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: current.id } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppError(422, 'PASSWORD_INCORRECT', '当前密码不正确');
    }
    await prisma.$transaction([
      prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(input.newPassword) } }),
      prisma.session.deleteMany({ where: { userId: user.id, NOT: { id: request.sessionId ?? '' } } }),
    ]);
    return reply.status(204).send();
  });
}

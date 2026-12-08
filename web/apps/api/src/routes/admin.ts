import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { Prisma } from '@prisma/client';
import { adminCreateUserSchema, adminResetPasswordSchema } from '@timetable/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { AppError, notFound, parseOrThrow } from '../errors.js';
import { getUser, hashPassword, serializeUser, toSafeUser } from '../auth.js';

async function requireAdmin(request: FastifyRequest, _reply: FastifyReply) {
  const user = getUser(request);
  if (user.role !== 'admin') {
    throw new AppError(403, 'FORBIDDEN', '仅管理员可访问');
  }
}

function serializeAdminUser(user: Parameters<typeof toSafeUser>[0]) {
  return {
    ...serializeUser(toSafeUser(user)),
    createdAt: user.createdAt.toISOString(),
  };
}

export async function adminRoutes(app: FastifyInstance) {
  const preHandler = [app.requireAuth, requireAdmin];

  app.get('/api/admin/users', { preHandler }, async () => {
    const users = await prisma.user.findMany({ orderBy: { createdAt: 'asc' } });
    return { users: users.map(serializeAdminUser) };
  });

  app.post('/api/admin/users', { preHandler }, async (request, reply) => {
    const input = parseOrThrow(adminCreateUserSchema.safeParse(request.body));
    const exists = await prisma.user.findUnique({ where: { username: input.username } });
    if (exists) throw new AppError(409, 'USERNAME_TAKEN', '该账号已存在');

    try {
      const user = await prisma.user.create({
        data: {
          username: input.username,
          passwordHash: await hashPassword(input.password),
          displayName: input.displayName || input.username,
          role: input.role,
          timezone: env.TZ,
        },
      });
      request.log.info(
        { admin: getUser(request).username, user: user.username },
        '创建账号',
      );
      return reply.status(201).send({ user: serializeAdminUser(user) });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new AppError(409, 'USERNAME_TAKEN', '该账号已存在');
      }
      throw error;
    }
  });

  app.post<{ Params: { id: string } }>(
    '/api/admin/users/:id/password',
    { preHandler },
    async (request, reply) => {
      const input = parseOrThrow(adminResetPasswordSchema.safeParse(request.body));
      if (!/^\d+$/.test(request.params.id)) throw notFound('账号不存在');
      const id = BigInt(request.params.id);

      const user = await prisma.user.findUnique({ where: { id } });
      if (!user) throw notFound('账号不存在');

      await prisma.$transaction([
        prisma.user.update({ where: { id }, data: { passwordHash: await hashPassword(input.password) } }),
        prisma.session.deleteMany({ where: { userId: id, NOT: { id: request.sessionId ?? '' } } }),
      ]);
      request.log.info(
        { admin: getUser(request).username, user: user.username },
        '重置密码',
      );
      return reply.status(204).send();
    },
  );
}

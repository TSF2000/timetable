import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import type { User } from '@prisma/client';
import { prisma } from './db.js';
import { env } from './env.js';
import { AppError } from './errors.js';

export type SafeUser = Omit<User, 'passwordHash'>;

declare module 'fastify' {
  interface FastifyRequest {
    user: SafeUser | null;
    sessionId: string | null;
  }
  interface FastifyInstance {
    requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export const cookieName = env.COOKIE_SECURE ? '__Host-sid' : 'sid';

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function toSafeUser(user: User): SafeUser {
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

export function serializeUser(user: SafeUser) {
  return {
    id: Number(user.id),
    username: user.username,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    timezone: user.timezone,
    defaultReminderMinutes: user.defaultReminderMinutes,
  };
}

export function getUser(request: FastifyRequest): SafeUser {
  if (!request.user) throw new AppError(401, 'UNAUTHORIZED', '请先登录');
  return request.user;
}

export async function hashPassword(password: string): Promise<string> {
  return argonHash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hash, password);
  } catch {
    return false;
  }
}

export async function createSession(request: FastifyRequest, reply: FastifyReply, userId: bigint): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + env.SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.session.create({
    data: {
      id: randomUUID(),
      userId,
      tokenHash: sha256(token),
      expiresAt,
      ip: request.ip,
      userAgent: request.headers['user-agent']?.slice(0, 255),
    },
  });
  reply.setCookie(cookieName, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: env.COOKIE_SECURE,
    maxAge: env.SESSION_TTL_DAYS * 24 * 60 * 60,
  });
  return token;
}

export function clearSessionCookie(reply: FastifyReply) {
  reply.clearCookie(cookieName, { path: '/', httpOnly: true, sameSite: 'lax', secure: env.COOKIE_SECURE });
}

export function registerAuth(app: FastifyInstance) {
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);

  app.decorate('requireAuth', async (request: FastifyRequest, reply: FastifyReply) => {
    const token = request.cookies?.[cookieName];
    if (!token) throw new AppError(401, 'UNAUTHORIZED', '请先登录');

    const session = await prisma.session.findUnique({
      where: { tokenHash: sha256(token) },
      include: { user: true },
    });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      clearSessionCookie(reply);
      throw new AppError(401, 'UNAUTHORIZED', '登录已过期，请重新登录');
    }

    request.user = toSafeUser(session.user);
    request.sessionId = session.id;

    // 首次登录强制改密：除查看自身信息、改密、退出登录外，其余接口一律拒绝
    if (request.user.mustChangePassword) {
      const path = request.url.split('?')[0];
      const allowed =
        (request.method === 'GET' && path === '/api/auth/me') ||
        (request.method === 'POST' && (path === '/api/auth/password' || path === '/api/auth/logout'));
      if (!allowed) {
        throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', '首次登录需要修改初始密码');
      }
    }

    // 每小时最多更新一次 lastUsedAt，避免每个请求都写库
    if (Date.now() - session.lastUsedAt.getTime() > 60 * 60 * 1000) {
      void prisma.session
        .update({ where: { id: session.id }, data: { lastUsedAt: new Date() } })
        .catch(() => undefined);
    }
  });
}

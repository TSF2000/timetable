import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { env } from './env.js';
import { registerAuth } from './auth.js';
import { AppError, errorHandler } from './errors.js';
import { authRoutes } from './routes/auth.js';
import { studentRoutes } from './routes/students.js';
import { lessonRoutes } from './routes/lessons.js';
import { paymentRoutes } from './routes/payments.js';
import { statsRoutes } from './routes/stats.js';
import { backupRoutes } from './routes/backup.js';
import { pushRoutes } from './routes/push.js';
import { calendarRoutes } from './routes/calendar.js';

export async function buildApp() {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL },
    bodyLimit: 1024 * 1024,
    trustProxy: true,
  });

  await app.register(cookie);
  await app.register(rateLimit, { global: false });

  registerAuth(app);
  app.setErrorHandler(errorHandler);

  const expectedOrigin = env.APP_ORIGIN.replace(/\/$/, '');
  app.addHook('onRequest', async (request) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return;
    const origin = request.headers.origin;
    const sameHost = origin === `${request.protocol}://${request.headers.host}`;
    if (origin && origin !== expectedOrigin && !sameHost) {
      throw new AppError(403, 'CSRF_ORIGIN_MISMATCH', '请求来源不合法');
    }
  });

  app.get('/api/health', async () => ({ ok: true, time: new Date().toISOString() }));

  await app.register(authRoutes);
  await app.register(studentRoutes);
  await app.register(lessonRoutes);
  await app.register(paymentRoutes);
  await app.register(statsRoutes);
  await app.register(backupRoutes);
  await app.register(pushRoutes);
  await app.register(calendarRoutes);

  // 生产环境可由 API 直接托管 Web 构建产物；开发时 Vite 提供前端
  const webDist = resolve(process.cwd(), env.WEB_DIST);
  if (existsSync(webDist)) {
    await app.register(fastifyStatic, { root: webDist, prefix: '/' });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: '接口不存在' } });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}

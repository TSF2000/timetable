import { existsSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import Fastify, { LogController } from 'fastify';
import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import { env } from './env.js';
import { logDestination, logger } from './logger.js';
import { registerAuth } from './auth.js';
import { AppError, errorHandler } from './errors.js';
import { authRoutes } from './routes/auth.js';
import { adminRoutes } from './routes/admin.js';
import { studentRoutes } from './routes/students.js';
import { lessonRoutes } from './routes/lessons.js';
import { paymentRoutes } from './routes/payments.js';
import { statsRoutes } from './routes/stats.js';
import { backupRoutes } from './routes/backup.js';
import { pushRoutes } from './routes/push.js';
import { calendarRoutes } from './routes/calendar.js';

const SLOW_REQUEST_MS = 1000;

export async function buildApp() {
  const app = Fastify({
    logger: { level: env.LOG_LEVEL, stream: logDestination },
    logController: new LogController({ disableRequestLogging: true }),
    // 非法 URL 在路由前被拒绝，不触发 onResponse，这里补一条 4xx 日志（响应保持原样）
    routerOptions: {
      onBadUrl: (path, request, response) => {
        logger.warn(
          { method: request.method, path, status: 400, ip: request.socket.remoteAddress },
          '请求异常',
        );
        const body = JSON.stringify({
          error: 'Bad Request',
          code: 'FST_ERR_BAD_URL',
          message: `'${path}' is not a valid url component`,
          statusCode: 400,
        });
        response.writeHead(400, {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        });
        response.end(body);
      },
    },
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
    if (!origin) return;
    // 仅比较主机名，忽略协议：经 https 反向隧道（如 natapp）代理时，
    // API 侧看到的协议是 http，但浏览器 Origin 是 https，域名一致即视为同源
    let sameHost = false;
    try {
      sameHost = new URL(origin).host === request.headers.host;
    } catch {
      sameHost = false;
    }
    if (origin !== expectedOrigin && !sameHost) {
      throw new AppError(403, 'CSRF_ORIGIN_MISMATCH', '请求来源不合法');
    }
  });

  app.get('/api/health', async () => ({ ok: true, time: new Date().toISOString() }));

  // 默认只记录 4xx、慢请求与业务事件；LOG_REQUESTS=1 时额外输出完整访问日志
  app.addHook('onResponse', async (request, reply) => {
    const status = reply.statusCode;
    const method = request.method;
    const path = request.url;
    const ip = request.ip;
    const ms = Math.round(reply.elapsedTime);
    const slow = ms >= SLOW_REQUEST_MS;

    if (status >= 400 && status < 500) {
      request.log.warn({ method, path, status, ip }, '请求异常');
    }
    if (slow) {
      request.log.warn({ method, path, ms }, '慢请求');
    }
    if (env.LOG_REQUESTS && status < 400 && !slow) {
      request.log.info({ method, path, status, ms, ip }, '请求');
    }
  });

  await app.register(authRoutes);
  await app.register(adminRoutes);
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
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: '/',
      // 关闭默认的 Cache-Control，改由 setHeaders 区分 HTML 与带 hash 的资源
      cacheControl: false,
      setHeaders(res, filePath) {
        if (filePath.includes(`${sep}assets${sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, must-revalidate');
        }
      },
    });
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith('/api')) {
        return reply.status(404).send({ error: { code: 'NOT_FOUND', message: '接口不存在' } });
      }
      return reply.sendFile('index.html');
    });
  }

  return app;
}

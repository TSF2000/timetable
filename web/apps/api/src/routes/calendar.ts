import type { FastifyInstance } from 'fastify';
import { getUser } from '../auth.js';
import { AppError } from '../errors.js';
import {
  buildIcs,
  getOrCreateCalendarToken,
  resolveCalendarUser,
  rotateCalendarToken,
} from '../services/calendarService.js';

export async function calendarRoutes(app: FastifyInstance) {
  app.get('/api/calendar/token', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    return getOrCreateCalendarToken(user.id);
  });

  app.post('/api/calendar/token/rotate', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    return rotateCalendarToken(user.id);
  });

  app.get('/api/calendar/:file', async (request, reply) => {
    const { file } = request.params as { file: string };
    if (!file.endsWith('.ics')) throw new AppError(404, 'NOT_FOUND', '日历订阅不存在');
    const token = file.slice(0, -4);
    const user = await resolveCalendarUser(token);
    if (user.mustChangePassword) {
      throw new AppError(403, 'PASSWORD_CHANGE_REQUIRED', '首次登录需要修改初始密码');
    }

    const query = request.query as { includeCompleted?: string; pastDays?: string; futureDays?: string };
    const result = await buildIcs(user.id, user.timezone, {
      includeCompleted: query.includeCompleted === '1' || query.includeCompleted === 'true',
      pastDays: query.pastDays ? Number(query.pastDays) : undefined,
      futureDays: query.futureDays ? Number(query.futureDays) : undefined,
    });

    const ifNoneMatch = request.headers['if-none-match'];
    if (ifNoneMatch && ifNoneMatch === `"${result.etag}"`) {
      return reply.status(304).send();
    }

    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('ETag', `"${result.etag}"`);
    reply.header('Cache-Control', 'private, max-age=300');
    return reply.send(result.content);
  });
}

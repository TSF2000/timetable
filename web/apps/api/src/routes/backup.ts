import type { FastifyInstance } from 'fastify';
import { backupFileSchema } from '@timetable/shared';
import { getUser } from '../auth.js';
import { AppError, parseOrThrow } from '../errors.js';
import { exportBackup, importBackup, readPreImportFile } from '../services/backupService.js';

export async function backupRoutes(app: FastifyInstance) {
  app.get('/api/backup/export', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const file = await exportBackup(user.id);
    request.log.info(
      {
        user: user.username,
        students: file.students.length,
        lessons: file.lessons.length,
        payments: file.payments.length,
        result: 'ok',
      },
      '备份导出',
    );
    const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="timetable-backup-${stamp}.json"`);
    return reply.send(JSON.stringify(file, null, 2));
  });

  app.post(
    '/api/backup/import',
    { preHandler: app.requireAuth, bodyLimit: 20 * 1024 * 1024 },
    async (request, reply) => {
      const user = getUser(request);
      const file = parseOrThrow(backupFileSchema.safeParse(request.body));
      const result = await importBackup(user.id, user.timezone, file);
      request.log.info(
        {
          user: user.username,
          students: result.students,
          lessons: result.lessons,
          payments: result.payments,
          result: 'ok',
        },
        '备份导入',
      );
      return reply.send({
        students: result.students,
        lessons: result.lessons,
        payments: result.payments,
        snapshot: result.snapshot,
      });
    },
  );

  app.get('/api/backup/pre-import/:name', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const { name } = request.params as { name: string };
    if (!name || name.includes('/') || name.includes('\\') || name.includes('..')) {
      throw new AppError(400, 'BAD_REQUEST', '非法的文件名');
    }
    const content = await readPreImportFile(user.id, name);
    reply.header('Content-Type', 'application/json; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${name}"`);
    return reply.send(content);
  });
}

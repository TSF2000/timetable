import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { prisma } from '../db.js';
import { getUser } from '../auth.js';
import { parseOrThrow } from '../errors.js';
import { ensureVapid, sendToUser } from '../services/pushService.js';

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(512),
  keys: z.object({
    p256dh: z.string().min(1).max(255),
    auth: z.string().min(1).max(255),
  }),
});

const deleteSchema = z.object({ endpoint: z.string().url().max(512) });

export async function pushRoutes(app: FastifyInstance) {
  app.get('/api/push/public-key', { preHandler: app.requireAuth }, async () => {
    const keys = await ensureVapid();
    return { publicKey: keys.publicKey };
  });

  app.post('/api/push/subscriptions', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const input = parseOrThrow(subscriptionSchema.safeParse(request.body));
    const userAgent = request.headers['user-agent']?.slice(0, 255) ?? null;

    const existing = await prisma.pushSubscription.findUnique({ where: { endpoint: input.endpoint } });
    if (existing) {
      await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: { userId: user.id, p256dh: input.keys.p256dh, auth: input.keys.auth, userAgent },
      });
    } else {
      await prisma.pushSubscription.create({
        data: {
          userId: user.id,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
          userAgent,
        },
      });
    }
    return reply.status(201).send({ ok: true });
  });

  app.delete('/api/push/subscriptions', { preHandler: app.requireAuth }, async (request, reply) => {
    const user = getUser(request);
    const input = parseOrThrow(deleteSchema.safeParse(request.body));
    await prisma.pushSubscription.deleteMany({ where: { endpoint: input.endpoint, userId: user.id } });
    return reply.status(204).send();
  });

  app.post('/api/push/test', { preHandler: app.requireAuth }, async (request) => {
    const user = getUser(request);
    const result = await sendToUser(user.id, {
      title: '排课 · 测试通知',
      body: '如果你看到这条通知，说明推送已经配置成功。',
      url: '/schedule',
      tag: 'test-notification',
    });
    return result;
  });
}

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import webpush from 'web-push';
import { prisma } from '../db.js';
import { env } from '../env.js';

let vapidKeys: { publicKey: string; privateKey: string } | null = null;

export async function ensureVapid(): Promise<{ publicKey: string; privateKey: string }> {
  if (vapidKeys) return vapidKeys;
  if (env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY) {
    vapidKeys = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  } else {
    const dir = resolve(process.cwd(), env.BACKUP_DIR);
    const file = resolve(dir, 'vapid.json');
    try {
      const raw = await readFile(file, 'utf8');
      vapidKeys = JSON.parse(raw) as { publicKey: string; privateKey: string };
    } catch {
      const generated = webpush.generateVAPIDKeys();
      vapidKeys = generated;
      await mkdir(dir, { recursive: true });
      await writeFile(file, JSON.stringify(generated, null, 2), { encoding: 'utf8', mode: 0o600 });
    }
  }
  webpush.setVapidDetails(env.VAPID_SUBJECT, vapidKeys.publicKey, vapidKeys.privateKey);
  return vapidKeys;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export async function sendToUser(userId: bigint, payload: PushPayload) {
  await ensureVapid();
  const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
  let sent = 0;
  let failed = 0;
  const stale: string[] = [];

  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification(
        {
          endpoint: subscription.endpoint,
          keys: { p256dh: subscription.p256dh, auth: subscription.auth },
        },
        JSON.stringify(payload),
      );
      sent += 1;
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        stale.push(subscription.id);
      } else {
        failed += 1;
      }
    }
  }

  if (stale.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } });
  }
  return { sent, failed, removed: stale.length };
}

import cron from 'node-cron';
import { cleanupExpiredSessions, processDueReminders } from './services/reminderService.js';

export function startScheduler(log: (message: string) => void = console.log) {
  cron.schedule('* * * * *', () => {
    processDueReminders()
      .then((result) => {
        if (result.processed > 0) {
          log(`[reminder] processed=${result.processed} sent=${result.sent} skipped=${result.skipped}`);
        }
      })
      .catch((error) => console.error('[reminder] failed', error));
  });

  cron.schedule('0 3 * * *', () => {
    cleanupExpiredSessions().catch((error) => console.error('[session-cleanup] failed', error));
  });

  // 启动后立即跑一次，避免刚启动时错过到期任务
  setTimeout(() => {
    processDueReminders().catch((error) => console.error('[reminder] initial run failed', error));
  }, 3000);

  log('[scheduler] reminder worker started (every minute)');
}

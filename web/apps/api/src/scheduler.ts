import cron from 'node-cron';
import { cleanupExpiredSessions, processDueReminders } from './services/reminderService.js';

export function startScheduler(
  log: (message: string) => void = console.log,
  logError: (message: string, error: unknown) => void = (message, error) =>
    console.error(message, error),
) {
  cron.schedule('* * * * *', () => {
    processDueReminders()
      .then((result) => {
        if (result.processed > 0) {
          log(
            `提醒处理完成 processed=${result.processed} sent=${result.sent} skipped=${result.skipped}`,
          );
        }
      })
      .catch((error) => logError('提醒处理失败', error));
  });

  cron.schedule('0 3 * * *', () => {
    cleanupExpiredSessions().catch((error) => logError('会话清理失败', error));
  });

  // 启动后立即跑一次，避免刚启动时错过到期任务
  setTimeout(() => {
    processDueReminders().catch((error) => logError('提醒初始执行失败', error));
  }, 3000);

  log('提醒任务已启动（每分钟检查）');
}

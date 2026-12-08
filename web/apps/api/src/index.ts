import { env } from './env.js';
import { buildApp } from './app.js';
import { closeLogger } from './logger.js';
import { startScheduler } from './scheduler.js';
import { prisma } from './db.js';

const app = await buildApp();

process.on('uncaughtException', (error) => {
  app.log.fatal({ err: error }, '未捕获异常');
  void closeLogger().finally(() => process.exit(1));
});
process.on('unhandledRejection', (reason) => {
  app.log.fatal({ err: reason }, '未处理的 Promise 拒绝');
  void closeLogger().finally(() => process.exit(1));
});

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  app.log.info(`服务启动完成 ${env.APP_ORIGIN}（监听 ${env.PORT}）`);
  if (env.RUN_WORKER) {
    startScheduler(
      (message) => app.log.info(message),
      (message, error) => app.log.error({ err: error }, message),
    );
  }
} catch (error) {
  app.log.error({ err: error }, '服务启动失败');
  process.exit(1);
}

async function shutdown(signal: string) {
  app.log.info(`收到 ${signal}，正在停止服务`);
  await app.close();
  await prisma.$disconnect();
  await closeLogger();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

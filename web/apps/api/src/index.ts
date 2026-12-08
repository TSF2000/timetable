import { env } from './env.js';
import { buildApp } from './app.js';
import { closeLogger } from './logger.js';
import { startScheduler } from './scheduler.js';
import { prisma } from './db.js';

const app = await buildApp();

try {
  await app.listen({ port: env.PORT, host: '0.0.0.0' });
  app.log.info(`API ready at ${env.APP_ORIGIN} (listening ${env.PORT})`);
  if (env.RUN_WORKER) {
    startScheduler((message) => app.log.info(message));
  }
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

async function shutdown(signal: string) {
  app.log.info(`received ${signal}, shutting down`);
  await app.close();
  await prisma.$disconnect();
  await closeLogger();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

import { startScheduler } from './scheduler.js';
import { prisma } from './db.js';

startScheduler(console.log);

process.on('SIGINT', async () => {
  await prisma.$disconnect();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await prisma.$disconnect();
  process.exit(0);
});

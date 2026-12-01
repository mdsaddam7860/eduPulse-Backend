import { app } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { startCronJobs } from './jobs/cron.js';

const server = app.listen(env.PORT, () => {
  logger.info(`EduPulse API listening on port ${env.PORT} (${env.NODE_ENV})`);
  startCronJobs();
});

async function shutdown(signal: string) {
  logger.info(`${signal} received, shutting down gracefully...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

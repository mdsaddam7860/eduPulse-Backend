import cron from 'node-cron';
import { logger } from '../config/logger.js';
import { prisma } from '../config/prisma.js';
import { sendPushToStudents } from '../providers/push.provider.js';
import { computeFeeStatus } from '../utils/time.js';

async function runTrackedJob(jobName: string, schedule: string, task: () => Promise<void>) {
  const started = Date.now();
  await prisma.cronJobRun.upsert({
    where: { jobName },
    create: { jobName, schedule, status: 'RUNNING', lastRunAt: new Date() },
    update: { status: 'RUNNING', lastRunAt: new Date(), lastError: null },
  });

  try {
    await task();
    await prisma.cronJobRun.update({
      where: { jobName },
      data: {
        status: 'SUCCESS',
        lastDurationMs: Date.now() - started,
        lastError: null,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown cron error';
    logger.error(`Cron job ${jobName} failed`, { message });
    await prisma.cronJobRun.update({
      where: { jobName },
      data: {
        status: 'FAILED',
        lastDurationMs: Date.now() - started,
        lastError: message,
      },
    });
  }
}

export function startCronJobs(): void {
  const jobs: Array<{ name: string; schedule: string; fn: () => Promise<void> }> = [
    {
      name: 'fee-status-sync',
      schedule: '0 0 * * *',
      fn: async () => {
        const unpaid = await prisma.feeInstallment.count({ where: { paidAt: null } });
        logger.info(`fee-status-sync checked ${unpaid} unpaid installments`);
      },
    },
    {
      name: 'daily-fee-reminders',
      schedule: '0 9 * * *',
      fn: async () => {
        const now = new Date();
        const unpaid = await prisma.feeInstallment.findMany({ where: { paidAt: null } });
        const targetIds = Array.from(
          new Set(
            unpaid
              .filter((ins) => {
                const st = computeFeeStatus(ins.dueDate, ins.paidAt, now);
                return st === 'DUE_SOON' || st === 'OVERDUE';
              })
              .map((ins) => ins.studentId),
          ),
        );
        if (targetIds.length > 0) {
          await sendPushToStudents(targetIds, (lang) => ({
            title: lang === 'hi' ? 'शुल्क भुगतान अनुस्मारक' : 'Fee Reminder',
            body:
              lang === 'hi'
                ? 'आपकी शुल्क किस्त देय है। कृपया ऐप में विवरण देखें।'
                : 'You have an upcoming or overdue fee installment.',
            route: '/fees',
          }));
        }
      },
    },
    {
      name: 'expired-token-cleanup',
      schedule: '0 3 * * *',
      fn: async () => {
        const now = new Date();
        await prisma.$transaction([
          prisma.studentRefreshToken.deleteMany({ where: { expiresAt: { lt: now } } }),
          prisma.adminRefreshToken.deleteMany({ where: { expiresAt: { lt: now } } }),
          prisma.otpChallenge.deleteMany({ where: { expiresAt: { lt: now } } }),
        ]);
      },
    },
  ];

  for (const job of jobs) {
    prisma.cronJobRun
      .upsert({
        where: { jobName: job.name },
        create: { jobName: job.name, schedule: job.schedule, status: 'IDLE' },
        update: { schedule: job.schedule },
      })
      .catch((err) => logger.warn('Failed to register cron job metadata', { err }));

    cron.schedule(
      job.schedule,
      () => {
        void runTrackedJob(job.name, job.schedule, job.fn);
      },
      { timezone: 'Asia/Kolkata' },
    );
  }
}

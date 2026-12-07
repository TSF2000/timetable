import {
  FORMAT_LABELS,
  LESSON_KIND_LABELS,
  STAGE_LABELS,
  SUBJECT_LABELS,
  formatLocalDate,
  formatLocalTime,
} from '@timetable/shared';
import { prisma } from '../db.js';
import { sendToUser } from './pushService.js';

let running = false;

export async function processDueReminders(): Promise<{ processed: number; sent: number; skipped: number }> {
  if (running) return { processed: 0, sent: 0, skipped: 0 };
  running = true;
  let sent = 0;
  let skipped = 0;

  try {
    const jobs = await prisma.reminderJob.findMany({
      where: { status: 'pending', fireAt: { lte: new Date() } },
      include: {
        lesson: { include: { students: { include: { student: true }, orderBy: { order: 'asc' } } } },
        user: true,
      },
      orderBy: { fireAt: 'asc' },
      take: 50,
    });

    for (const job of jobs) {
      const now = new Date();
      const lesson = job.lesson;
      if (lesson.isCompleted || !lesson.reminderEnabled || lesson.startAt.getTime() <= now.getTime()) {
        await prisma.reminderJob.update({ where: { id: job.id }, data: { status: 'skipped' } });
        skipped += 1;
        continue;
      }

      const tz = job.user.timezone;
      const names = lesson.students.map((row) => row.student.name).filter(Boolean);
      const summary =
        names.length === 0
          ? '课程'
          : names.length <= 2
            ? names.join('、')
            : `${names.slice(0, 2).join('、')} +${names.length - 2}`;

      const result = await sendToUser(job.userId, {
        title: `${summary} · ${LESSON_KIND_LABELS[lesson.kind]}`,
        body: `${formatLocalTime(lesson.startAt, tz)} ${SUBJECT_LABELS[lesson.subject]} · ${STAGE_LABELS[lesson.stage]} · ${FORMAT_LABELS[lesson.format]}`,
        url: `/schedule?week=${formatLocalDate(lesson.startAt, tz)}`,
        tag: `lesson-${lesson.id}`,
      });

      if (result.sent > 0) {
        sent += 1;
        await prisma.reminderJob.update({
          where: { id: job.id },
          data: { status: 'sent', sentAt: now, attempts: { increment: 1 } },
        });
      } else {
        await prisma.reminderJob.update({
          where: { id: job.id },
          data: {
            status: 'failed',
            attempts: { increment: 1 },
            lastError: result.removed > 0 ? '推送订阅已失效' : '没有可用的推送订阅或发送失败',
          },
        });
      }
    }

    return { processed: jobs.length, sent, skipped };
  } finally {
    running = false;
  }
}

export async function cleanupExpiredSessions(): Promise<void> {
  await prisma.session.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}

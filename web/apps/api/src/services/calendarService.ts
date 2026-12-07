import { createHmac, randomBytes } from 'node:crypto';
import { DateTime } from 'luxon';
import {
  CLASS_KIND_LABELS,
  FORMAT_LABELS,
  LESSON_KIND_LABELS,
  STAGE_LABELS,
  SUBJECT_LABELS,
} from '@timetable/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { sha256 } from '../auth.js';
import { AppError } from '../errors.js';

function deriveToken(userId: bigint, nonce: string): string {
  return createHmac('sha256', env.SESSION_SECRET)
    .update(`calendar:${userId.toString()}:${nonce}`)
    .digest('base64url');
}

function webcalUrl(token: string): string {
  return `${env.APP_ORIGIN.replace(/^https?/, 'webcal')}/api/calendar/${token}.ics`;
}

export async function getOrCreateCalendarToken(userId: bigint) {
  let row = await prisma.calendarToken.findUnique({ where: { userId } });
  if (!row) {
    const nonce = randomBytes(16).toString('hex');
    const token = deriveToken(userId, nonce);
    row = await prisma.calendarToken.create({
      data: { userId, nonce, tokenHash: sha256(token) },
    });
  }
  const token = deriveToken(userId, row.nonce);
  return {
    token,
    path: `/api/calendar/${token}.ics`,
    webcalUrl: webcalUrl(token),
  };
}

export async function rotateCalendarToken(userId: bigint) {
  const nonce = randomBytes(16).toString('hex');
  const token = deriveToken(userId, nonce);
  await prisma.calendarToken.upsert({
    where: { userId },
    create: { userId, nonce, tokenHash: sha256(token) },
    update: { nonce, tokenHash: sha256(token) },
  });
  return {
    token,
    path: `/api/calendar/${token}.ics`,
    webcalUrl: webcalUrl(token),
  };
}

export async function resolveCalendarUser(token: string) {
  const row = await prisma.calendarToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!row) throw new AppError(404, 'NOT_FOUND', '日历订阅不存在或已失效');
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > 24 * 60 * 60 * 1000) {
    void prisma.calendarToken.update({ where: { id: row.id }, data: { lastUsedAt: new Date() } }).catch(() => undefined);
  }
  return row.user;
}

function escapeText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

function utcStamp(date: Date): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).toFormat("yyyyMMdd'T'HHmmss'Z'");
}

export async function buildIcs(
  userId: bigint,
  tz: string,
  options: { includeCompleted?: boolean; pastDays?: number; futureDays?: number },
): Promise<{ content: string; etag: string }> {
  const now = DateTime.now().setZone(tz);
  const pastDays = Math.min(Math.max(options.pastDays ?? 7, 0), 365);
  const futureDays = Math.min(Math.max(options.futureDays ?? 90, 1), 365);
  const from = now.minus({ days: pastDays }).startOf('day').toUTC().toJSDate();
  const to = now.plus({ days: futureDays }).endOf('day').toUTC().toJSDate();

  const lessons = await prisma.lesson.findMany({
    where: {
      userId,
      startAt: { gte: from, lte: to },
      isCompleted: options.includeCompleted ? undefined : false,
    },
    include: { students: { include: { student: true }, orderBy: { order: 'asc' } } },
    orderBy: { startAt: 'asc' },
  });

  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Timetable//Web MVP//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:排课',
    `X-WR-TIMEZONE:${tz}`,
  ];

  for (const lesson of lessons) {
    const names = lesson.students.map((row) => row.student.name).filter(Boolean);
    const summary =
      names.length === 0
        ? '课程'
        : names.length <= 2
          ? names.join('、')
          : `${names.slice(0, 2).join('、')} +${names.length - 2}`;
    const description = `${SUBJECT_LABELS[lesson.subject]} · ${STAGE_LABELS[lesson.stage]} · ${FORMAT_LABELS[lesson.format]} · ${CLASS_KIND_LABELS[lesson.classKind]}`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${lesson.id}@timetable`,
      `DTSTAMP:${utcStamp(new Date())}`,
      `DTSTART:${utcStamp(lesson.startAt)}`,
      `DTEND:${utcStamp(lesson.endAt)}`,
      `SUMMARY:${escapeText(`${summary} · ${LESSON_KIND_LABELS[lesson.kind]}`)}`,
      `DESCRIPTION:${escapeText(description)}`,
      lesson.format === 'online' ? 'LOCATION:线上' : 'LOCATION:线下',
      'STATUS:CONFIRMED',
      'END:VEVENT',
    );
  }

  lines.push('END:VCALENDAR');
  const content = `${lines.join('\r\n')}\r\n`;
  return { content, etag: sha256(content).slice(0, 32) };
}

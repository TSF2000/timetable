import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import type { BackupFile } from '@timetable/shared';
import { HOURS_PER_LESSON, toISOSeconds } from '@timetable/shared';
import { prisma } from '../db.js';
import { env } from '../env.js';
import { AppError } from '../errors.js';

const BACKUP_DIR = resolve(process.cwd(), env.BACKUP_DIR);
const FILE_RE = /^pre-import-(\d+)-(\d{4}-\d{2}-\d{2}T[\d-]+Z)\.json$/;

function dateOnly(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00.000Z`);
}

function localDate(date: Date, tz: string): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(tz).toISODate()!;
}

export async function exportBackup(userId: bigint): Promise<BackupFile> {
  const [students, prices, payments, lessons] = await Promise.all([
    prisma.student.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
    prisma.studentPrice.findMany({ where: { student: { userId } } }),
    prisma.payment.findMany({ where: { userId }, orderBy: { paidAt: 'asc' } }),
    prisma.lesson.findMany({
      where: { userId },
      include: { students: { orderBy: { order: 'asc' } } },
      orderBy: { startAt: 'asc' },
    }),
  ]);

  const pricesByStudent = new Map<string, typeof prices>();
  for (const price of prices) {
    const list = pricesByStudent.get(price.studentId) ?? [];
    list.push(price);
    pricesByStudent.set(price.studentId, list);
  }

  return {
    version: 1,
    exportedAt: toISOSeconds(new Date()),
    students: students.map((student) => ({
      id: student.id,
      name: student.name,
      stage: student.stage,
      note: student.note,
      pricePerHour: Number(student.pricePerHour),
      paymentMethod: student.paymentMethod,
      createdAt: toISOSeconds(student.createdAt),
      prices: (pricesByStudent.get(student.id) ?? []).map((price) => ({
        subject: price.subject,
        format: price.format,
        classKind: price.classKind,
        price: Number(price.price),
      })),
    })),
    payments: payments.map((payment) => ({
      id: payment.id,
      studentID: payment.studentId,
      kind: payment.kind,
      subject: payment.subject,
      format: payment.format,
      classKind: payment.classKind,
      unitPrice: Number(payment.unitPrice),
      amount: Number(payment.amount),
      lessonCount: payment.lessonCount,
      remainingLessons: payment.remainingLessons,
      date: toISOSeconds(payment.paidAt),
      note: payment.note,
    })),
    lessons: lessons.map((lesson) => ({
      id: lesson.id,
      kind: lesson.kind,
      subject: lesson.subject,
      stage: lesson.stage,
      format: lesson.format,
      classKind: lesson.classKind,
      startDate: toISOSeconds(lesson.startAt),
      endDate: toISOSeconds(lesson.endAt),
      isCompleted: lesson.isCompleted,
      reminderEnabled: lesson.reminderEnabled,
      reminderMinutes: lesson.reminderMinutes,
      seriesID: lesson.seriesId,
      createdAt: toISOSeconds(lesson.createdAt),
      participants: lesson.students.map((row) => ({
        studentID: row.studentId,
        order: row.order,
        price: Number(row.price),
        consumedPaymentID: row.consumedPaymentId,
      })),
    })),
  };
}

async function writeSnapshot(userId: bigint, file: BackupFile): Promise<string> {
  await mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const name = `pre-import-${userId}-${stamp}.json`;
  await writeFile(resolve(BACKUP_DIR, name), JSON.stringify(file, null, 2), { encoding: 'utf8', mode: 0o600 });
  return name;
}

export async function importBackup(
  userId: bigint,
  tz: string,
  file: BackupFile,
): Promise<{ students: number; lessons: number; payments: number; snapshot: string }> {
  const snapshot = await writeSnapshot(userId, await exportBackup(userId));

  const result = await prisma.$transaction(async (tx) => {
    const lessonIds = (
      await tx.lesson.findMany({ where: { userId }, select: { id: true } })
    ).map((row) => row.id);

    if (lessonIds.length > 0) {
      await tx.lessonStudent.deleteMany({ where: { lessonId: { in: lessonIds } } });
      await tx.reminderJob.deleteMany({ where: { lessonId: { in: lessonIds } } });
    }
    await tx.lesson.deleteMany({ where: { userId } });
    await tx.lessonSeries.deleteMany({ where: { userId } });
    await tx.payment.deleteMany({ where: { userId } });
    await tx.student.deleteMany({ where: { userId } });

    // 导入时重新生成主键，避免同一份备份导入多个账号时 UUID 冲突
    const studentMap = new Map<string, string>();
    for (const student of file.students) {
      const id = randomUUID();
      studentMap.set(student.id, id);
      await tx.student.create({
        data: {
          id,
          userId,
          name: student.name,
          stage: student.stage,
          note: student.note,
          pricePerHour: student.pricePerHour,
          paymentMethod: student.paymentMethod,
          createdAt: new Date(student.createdAt),
        },
      });
      if (student.prices.length > 0) {
        await tx.studentPrice.createMany({
          data: student.prices.map((price) => ({
            studentId: id,
            subject: price.subject,
            format: price.format ?? null,
            classKind: price.classKind ?? null,
            price: price.price,
          })),
        });
      }
    }

    const paymentMap = new Map<string, string>();
    for (const payment of file.payments) {
      const id = randomUUID();
      paymentMap.set(payment.id, id);
      await tx.payment.create({
        data: {
          id,
          userId,
          studentId: studentMap.get(payment.studentID)!,
          kind: payment.kind,
          subject: payment.subject,
          format: payment.format,
          classKind: payment.classKind,
          unitPrice:
            payment.unitPrice ??
            (payment.kind === 'package' && payment.lessonCount > 0
              ? Math.round((payment.amount / (payment.lessonCount * HOURS_PER_LESSON)) * 100) / 100
              : payment.amount),
          amount: payment.amount,
          lessonCount: payment.lessonCount,
          remainingLessons: payment.remainingLessons,
          paidAt: new Date(payment.date),
          paymentMethod: '',
          note: payment.note,
        },
      });
    }

    // 按 iOS 的 seriesID 分组重建 lesson_series
    const groups = new Map<string, { start: string; end: string }>();
    for (const lesson of file.lessons) {
      if (!lesson.seriesID) continue;
      const start = localDate(new Date(lesson.startDate), tz);
      const end = localDate(new Date(lesson.startDate), tz);
      const group = groups.get(lesson.seriesID);
      if (!group) {
        groups.set(lesson.seriesID, { start, end });
      } else {
        if (start < group.start) group.start = start;
        if (end > group.end) group.end = end;
      }
    }
    const seriesMap = new Map<string, string>();
    for (const [oldId, group] of groups) {
      const existing = await tx.lessonSeries.findUnique({ where: { id: oldId } });
      const id = existing ? randomUUID() : oldId;
      seriesMap.set(oldId, id);
      await tx.lessonSeries.create({
        data: { id, userId, repeatStart: dateOnly(group.start), repeatUntil: dateOnly(group.end) },
      });
    }

    for (const lesson of file.lessons) {
      const startAt = new Date(lesson.startDate);
      const endAt = new Date(lesson.endDate);
      const lessonId = randomUUID();
      await tx.lesson.create({
        data: {
          id: lessonId,
          userId,
          seriesId: lesson.seriesID ? (seriesMap.get(lesson.seriesID) ?? null) : null,
          kind: lesson.kind,
          subject: lesson.subject,
          stage: lesson.stage,
          format: lesson.format,
          classKind: lesson.classKind,
          startAt,
          endAt,
          isCompleted: lesson.isCompleted,
          completedAt: lesson.isCompleted ? endAt : null,
          reminderEnabled: lesson.reminderEnabled,
          reminderMinutes: lesson.reminderMinutes,
          createdAt: new Date(lesson.createdAt),
          students: {
            create: [...lesson.participants]
              .sort((a, b) => a.order - b.order)
              .filter((participant) => studentMap.has(participant.studentID))
              .map((participant, index) => ({
                studentId: studentMap.get(participant.studentID)!,
                order: index,
                price: participant.price,
                consumedPaymentId: participant.consumedPaymentID
                  ? (paymentMap.get(participant.consumedPaymentID) ?? null)
                  : null,
              })),
          },
        },
      });

      if (!lesson.isCompleted && lesson.reminderEnabled) {
        const fireAt = new Date(startAt.getTime() - lesson.reminderMinutes * 60_000);
        if (fireAt.getTime() > Date.now()) {
          await tx.reminderJob.create({ data: { userId, lessonId, fireAt } });
        }
      }
    }

    return { students: file.students.length, lessons: file.lessons.length, payments: file.payments.length };
  });

  return { ...result, snapshot };
}

export async function readPreImportFile(userId: bigint, name: string): Promise<Buffer> {
  const match = FILE_RE.exec(name);
  if (!match || match[1] !== userId.toString()) {
    throw new AppError(400, 'BAD_REQUEST', '非法的文件名');
  }
  const filePath = resolve(BACKUP_DIR, name);
  if (!filePath.startsWith(BACKUP_DIR + sep)) {
    throw new AppError(400, 'BAD_REQUEST', '非法的文件路径');
  }
  try {
    return await readFile(filePath);
  } catch {
    throw new AppError(404, 'NOT_FOUND', '快照文件不存在或已过期');
  }
}

import { DateTime } from 'luxon';
import type { Prisma } from '@prisma/client';
import type { LessonCreateInput, LessonUpdateInput } from '@timetable/shared';
import { prisma, type Tx } from '../db.js';
import { AppError, notFound } from '../errors.js';

export const lessonInclude = {
  students: { include: { student: true }, orderBy: { order: 'asc' } },
  series: true,
} satisfies Prisma.LessonInclude;

export type LessonWithStudents = Prisma.LessonGetPayload<{ include: typeof lessonInclude }>;

type LessonKindValue = LessonWithStudents['kind'];

function localDateOf(date: Date, tz: string): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(tz).toISODate()!;
}

function localTimeOf(date: Date, tz: string): string {
  return DateTime.fromJSDate(date, { zone: 'utc' }).setZone(tz).toFormat('HH:mm');
}

function localDateTime(dateISO: string, time: string, tz: string): Date {
  const dt = DateTime.fromISO(`${dateISO}T${time}`, { zone: tz });
  if (!dt.isValid) throw new AppError(422, 'VALIDATION_ERROR', '日期或时间不合法');
  return dt.toUTC().toJSDate();
}

function dateOnly(dateISO: string): Date {
  return new Date(`${dateISO}T00:00:00.000Z`);
}

async function lockLesson(tx: Tx, userId: bigint, lessonId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM lessons WHERE id = ${lessonId} AND user_id = ${userId} FOR UPDATE`;
  if (rows.length === 0) throw notFound('课程不存在');
}

/** 从最早收款、且有剩余课时的套餐中扣 1 节，返回套餐 ID */
async function consumeOne(tx: Tx, userId: bigint, studentId: string): Promise<string | null> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM payments
    WHERE user_id = ${userId} AND student_id = ${studentId}
      AND kind = 'package' AND remaining_lessons > 0
    ORDER BY paid_at ASC, id ASC
    LIMIT 1 FOR UPDATE`;
  const paymentId = rows[0]?.id;
  if (!paymentId) return null;
  await tx.$executeRaw`
    UPDATE payments SET remaining_lessons = remaining_lessons - 1
    WHERE id = ${paymentId} AND user_id = ${userId}`;
  return paymentId;
}

async function restoreOne(tx: Tx, userId: bigint, paymentId: string): Promise<void> {
  await tx.$executeRaw`
    UPDATE payments SET remaining_lessons = LEAST(lesson_count, remaining_lessons + 1)
    WHERE id = ${paymentId} AND user_id = ${userId}`;
}

export async function syncReminderJob(tx: Tx, lessonId: string): Promise<void> {
  await tx.reminderJob.deleteMany({ where: { lessonId } });
  const lesson = await tx.lesson.findUnique({ where: { id: lessonId } });
  if (!lesson || lesson.isCompleted || !lesson.reminderEnabled) return;
  const now = new Date();
  if (lesson.startAt.getTime() <= now.getTime()) return;
  let fireAt = new Date(lesson.startAt.getTime() - lesson.reminderMinutes * 60_000);
  if (fireAt.getTime() < now.getTime()) fireAt = now;
  await tx.reminderJob.create({
    data: { userId: lesson.userId, lessonId, fireAt },
  });
}

async function restoreAllConsumed(tx: Tx, userId: bigint, lessonId: string): Promise<void> {
  const rows = await tx.lessonStudent.findMany({ where: { lessonId } });
  for (const row of rows) {
    if (row.consumedPaymentId) {
      await restoreOne(tx, userId, row.consumedPaymentId);
    }
  }
  await tx.lessonStudent.updateMany({ where: { lessonId }, data: { consumedPaymentId: null } });
}

/** 设置已上/未上，并处理扣课时或恢复 */
async function setCompletedState(
  tx: Tx,
  userId: bigint,
  lesson: LessonWithStudents,
  completed: boolean,
): Promise<void> {
  if (lesson.isCompleted === completed) return;

  if (completed) {
    if (lesson.kind === 'regular') {
      for (const participant of lesson.students) {
        if (participant.consumedPaymentId) continue;
        const paymentId = await consumeOne(tx, userId, participant.studentId);
        if (paymentId) {
          await tx.lessonStudent.update({
            where: { lessonId_studentId: { lessonId: lesson.id, studentId: participant.studentId } },
            data: { consumedPaymentId: paymentId },
          });
        }
      }
    }
    await tx.lesson.update({
      where: { id: lesson.id },
      data: { isCompleted: true, completedAt: new Date() },
    });
    await tx.reminderJob.updateMany({ where: { lessonId: lesson.id }, data: { status: 'skipped' } });
  } else {
    await restoreAllConsumed(tx, userId, lesson.id);
    await tx.lesson.update({
      where: { id: lesson.id },
      data: { isCompleted: false, completedAt: null },
    });
    await syncReminderJob(tx, lesson.id);
  }
}

async function ensureStudentsBelong(tx: Tx, userId: bigint, studentIds: string[]) {
  const unique = [...new Set(studentIds)];
  const count = await tx.student.count({ where: { userId, id: { in: unique } } });
  if (count !== unique.length) {
    throw new AppError(422, 'VALIDATION_ERROR', '存在不属于当前账号的学生');
  }
  return unique;
}

async function syncParticipants(
  tx: Tx,
  userId: bigint,
  lessonId: string,
  studentIds: string[],
  isCompleted: boolean,
  kind: LessonKindValue,
): Promise<void> {
  const existing = await tx.lessonStudent.findMany({ where: { lessonId } });
  const existingMap = new Map(existing.map((row) => [row.studentId, row]));
  const newSet = new Set(studentIds);

  for (const row of existing) {
    if (!newSet.has(row.studentId)) {
      if (row.consumedPaymentId) await restoreOne(tx, userId, row.consumedPaymentId);
      await tx.lessonStudent.delete({ where: { lessonId_studentId: { lessonId, studentId: row.studentId } } });
    }
  }

  for (let index = 0; index < studentIds.length; index += 1) {
    const studentId = studentIds[index];
    const row = existingMap.get(studentId);
    if (row) {
      if (row.order !== index) {
        await tx.lessonStudent.update({
          where: { lessonId_studentId: { lessonId, studentId } },
          data: { order: index },
        });
      }
      continue;
    }
    let consumedPaymentId: string | null = null;
    if (isCompleted && kind === 'regular') {
      consumedPaymentId = await consumeOne(tx, userId, studentId);
    }
    await tx.lessonStudent.create({
      data: { lessonId, studentId, order: index, consumedPaymentId },
    });
  }
}

/** 课程类型从正课改为复习/试听（或反过来）时，同步已上课的扣课时 */
async function reconcileKindChange(
  tx: Tx,
  userId: bigint,
  lesson: LessonWithStudents,
  newKind: LessonKindValue,
): Promise<void> {
  if (!lesson.isCompleted) return;
  if (lesson.kind === 'regular' && newKind !== 'regular') {
    await restoreAllConsumed(tx, userId, lesson.id);
    return;
  }
  if (lesson.kind !== 'regular' && newKind === 'regular') {
    const rows = await tx.lessonStudent.findMany({ where: { lessonId: lesson.id } });
    for (const row of rows) {
      if (row.consumedPaymentId) continue;
      const paymentId = await consumeOne(tx, userId, row.studentId);
      if (paymentId) {
        await tx.lessonStudent.update({
          where: { lessonId_studentId: { lessonId: lesson.id, studentId: row.studentId } },
          data: { consumedPaymentId: paymentId },
        });
      }
    }
  }
}

export async function createLessons(
  userId: bigint,
  tz: string,
  input: LessonCreateInput,
): Promise<{ ids: string[]; seriesId: string | null }> {
  return prismaTransaction(async (tx) => {
    const studentIds = await ensureStudentsBelong(tx, userId, input.students);
    const isRepeat = !!input.repeat?.enabled;

    if (isRepeat) {
      const untilISO = input.repeat!.until!;
      const start = DateTime.fromISO(input.date, { zone: tz }).startOf('day');
      const until = DateTime.fromISO(untilISO, { zone: tz }).startOf('day');
      if (!start.isValid || !until.isValid || until < start) {
        throw new AppError(422, 'VALIDATION_ERROR', '重复结束日期不能早于开始日期');
      }
      const dates: string[] = [];
      for (let cursor = start; cursor <= until; cursor = cursor.plus({ weeks: 1 })) {
        dates.push(cursor.toISODate()!);
      }
      if (dates.length === 0) throw new AppError(422, 'VALIDATION_ERROR', '重复日期为空');
      if (dates.length > 120) throw new AppError(422, 'REPEAT_TOO_LONG', '单次最多生成 120 节课');

      const series = await tx.lessonSeries.create({
        data: {
          userId,
          repeatStart: dateOnly(input.date),
          repeatUntil: dateOnly(untilISO),
        },
      });

      const ids: string[] = [];
      for (const dateISO of dates) {
        const lesson = await tx.lesson.create({
          data: {
            userId,
            seriesId: series.id,
            kind: input.kind,
            subject: input.subject,
            stage: input.stage,
            format: input.format,
            classKind: input.classKind,
            startAt: localDateTime(dateISO, input.startTime, tz),
            endAt: localDateTime(dateISO, input.endTime, tz),
            isCompleted: false,
            reminderEnabled: input.reminderEnabled ?? true,
            reminderMinutes: input.reminderMinutes ?? 15,
            students: {
              create: studentIds.map((studentId, order) => ({ studentId, order })),
            },
          },
        });
        ids.push(lesson.id);
        await syncReminderJob(tx, lesson.id);
      }
      return { ids, seriesId: series.id };
    }

    const lesson = await tx.lesson.create({
      data: {
        userId,
        kind: input.kind,
        subject: input.subject,
        stage: input.stage,
        format: input.format,
        classKind: input.classKind,
        startAt: localDateTime(input.date, input.startTime, tz),
        endAt: localDateTime(input.date, input.endTime, tz),
        isCompleted: false,
        reminderEnabled: input.reminderEnabled ?? true,
        reminderMinutes: input.reminderMinutes ?? 15,
        students: {
          create: studentIds.map((studentId, order) => ({ studentId, order })),
        },
      },
      include: lessonInclude,
    });

    if (input.isCompleted) {
      await setCompletedState(tx, userId, lesson, true);
    }
    await syncReminderJob(tx, lesson.id);
    return { ids: [lesson.id], seriesId: null };
  });
}

export async function updateLesson(
  userId: bigint,
  tz: string,
  lessonId: string,
  input: LessonUpdateInput,
): Promise<void> {
  await prismaTransaction(async (tx) => {
    await lockLesson(tx, userId, lessonId);
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, userId },
      include: lessonInclude,
    });
    if (!lesson) throw notFound('课程不存在');

    if (input.scope === 'future' && lesson.seriesId) {
      await updateFutureSeries(tx, userId, tz, lesson, input);
      return;
    }

    if (input.students) {
      const studentIds = await ensureStudentsBelong(tx, userId, input.students);
      await syncParticipants(tx, userId, lesson.id, studentIds, lesson.isCompleted, lesson.kind);
    }

    const dateISO = input.date ?? localDateOf(lesson.startAt, tz);
    const startTime = input.startTime ?? localTimeOf(lesson.startAt, tz);
    const endTime = input.endTime ?? localTimeOf(lesson.endAt, tz);

    const nextKind = input.kind ?? lesson.kind;
    if (lesson.kind !== nextKind) {
      await reconcileKindChange(tx, userId, lesson, nextKind);
    }

    const data: Prisma.LessonUncheckedUpdateInput = {
      kind: input.kind ?? undefined,
      subject: input.subject ?? undefined,
      stage: input.stage ?? undefined,
      format: input.format ?? undefined,
      classKind: input.classKind ?? undefined,
      reminderEnabled: input.reminderEnabled ?? undefined,
      reminderMinutes: input.reminderMinutes ?? undefined,
      startAt: localDateTime(dateISO, startTime, tz),
      endAt: localDateTime(dateISO, endTime, tz),
    };
    await tx.lesson.update({ where: { id: lesson.id }, data });

    if (input.isCompleted !== undefined) {
      const refreshed = await tx.lesson.findUniqueOrThrow({ where: { id: lesson.id }, include: lessonInclude });
      await setCompletedState(tx, userId, refreshed, input.isCompleted);
    }

    await syncReminderJob(tx, lesson.id);
  });
}

async function updateFutureSeries(
  tx: Tx,
  userId: bigint,
  tz: string,
  anchor: LessonWithStudents,
  input: LessonUpdateInput,
): Promise<void> {
  const series = await tx.lessonSeries.findFirst({ where: { id: anchor.seriesId!, userId } });
  if (!series) throw notFound('重复系列不存在');

  const all = await tx.lesson.findMany({
    where: { userId, seriesId: series.id },
    include: lessonInclude,
    orderBy: { startAt: 'asc' },
  });
  const anchorDate = localDateOf(anchor.startAt, tz);
  const currentUntil = localDateOf(series.repeatUntil, tz);
  const newUntil = input.repeatUntil ?? currentUntil;

  const studentIds = input.students ? await ensureStudentsBelong(tx, userId, input.students) : null;

  for (const lesson of all) {
    const lessonDate = localDateOf(lesson.startAt, tz);
    if (lessonDate < anchorDate) continue;

    if (lessonDate > newUntil) {
      await restoreAllConsumed(tx, userId, lesson.id);
      await tx.lesson.delete({ where: { id: lesson.id } });
      continue;
    }

    if (studentIds) {
      await syncParticipants(tx, userId, lesson.id, studentIds, lesson.isCompleted, input.kind ?? lesson.kind);
    }

    const nextKind = input.kind ?? lesson.kind;
    if (lesson.kind !== nextKind) {
      await reconcileKindChange(tx, userId, lesson, nextKind);
    }

    const startTime = input.startTime ?? localTimeOf(lesson.startAt, tz);
    const endTime = input.endTime ?? localTimeOf(lesson.endAt, tz);
    await tx.lesson.update({
      where: { id: lesson.id },
      data: {
        kind: input.kind ?? undefined,
        subject: input.subject ?? undefined,
        stage: input.stage ?? undefined,
        format: input.format ?? undefined,
        classKind: input.classKind ?? undefined,
        reminderEnabled: input.reminderEnabled ?? undefined,
        reminderMinutes: input.reminderMinutes ?? undefined,
        startAt: localDateTime(lessonDate, startTime, tz),
        endAt: localDateTime(lessonDate, endTime, tz),
      },
    });

    // 已上状态只作用于当前这节课
    if (lesson.id === anchor.id && input.isCompleted !== undefined) {
      const refreshed = await tx.lesson.findUniqueOrThrow({ where: { id: lesson.id }, include: lessonInclude });
      await setCompletedState(tx, userId, refreshed, input.isCompleted);
    }

    await syncReminderJob(tx, lesson.id);
  }

  // 延长重复结束日期：从旧结束日期之后补齐，不复活中间被单次删除的课
  if (newUntil > currentUntil) {
    const template = await tx.lesson.findUniqueOrThrow({ where: { id: anchor.id }, include: lessonInclude });
    const templateStudentIds = studentIds ?? template.students.map((s) => s.studentId);
    const startCursor = DateTime.fromISO(currentUntil, { zone: tz }).plus({ weeks: 1 });
    const untilCursor = DateTime.fromISO(newUntil, { zone: tz });
    const totalExisting = await tx.lesson.count({ where: { seriesId: series.id } });
    const extraDates: string[] = [];
    for (let cursor = startCursor; cursor <= untilCursor; cursor = cursor.plus({ weeks: 1 })) {
      extraDates.push(cursor.toISODate()!);
    }
    if (totalExisting + extraDates.length > 120) {
      throw new AppError(422, 'REPEAT_TOO_LONG', '单次最多生成 120 节课');
    }
    const startTime = input.startTime ?? localTimeOf(template.startAt, tz);
    const endTime = input.endTime ?? localTimeOf(template.endAt, tz);
    for (const dateISO of extraDates) {
      const created = await tx.lesson.create({
        data: {
          userId,
          seriesId: series.id,
          kind: input.kind ?? template.kind,
          subject: input.subject ?? template.subject,
          stage: input.stage ?? template.stage,
          format: input.format ?? template.format,
          classKind: input.classKind ?? template.classKind,
          startAt: localDateTime(dateISO, startTime, tz),
          endAt: localDateTime(dateISO, endTime, tz),
          isCompleted: false,
          reminderEnabled: input.reminderEnabled ?? template.reminderEnabled,
          reminderMinutes: input.reminderMinutes ?? template.reminderMinutes,
          students: { create: templateStudentIds.map((studentId, order) => ({ studentId, order })) },
        },
      });
      await syncReminderJob(tx, created.id);
    }
  }

  await tx.lessonSeries.update({
    where: { id: series.id },
    data: { repeatUntil: dateOnly(newUntil) },
  });
  await cleanupSeries(tx, userId, tz, series.id);
}

export async function setLessonCompleted(
  userId: bigint,
  lessonId: string,
  completed: boolean,
): Promise<void> {
  await prismaTransaction(async (tx) => {
    await lockLesson(tx, userId, lessonId);
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, userId },
      include: lessonInclude,
    });
    if (!lesson) throw notFound('课程不存在');
    await setCompletedState(tx, userId, lesson, completed);
  });
}

async function cleanupSeries(tx: Tx, userId: bigint, tz: string, seriesId: string): Promise<void> {
  const remaining = await tx.lesson.findMany({
    where: { userId, seriesId },
    orderBy: { startAt: 'desc' },
    take: 1,
  });
  if (remaining.length === 0) {
    await tx.lessonSeries.deleteMany({ where: { id: seriesId, userId } });
    return;
  }
  const lastDate = localDateOf(remaining[0].startAt, tz);
  await tx.lessonSeries.update({
    where: { id: seriesId },
    data: { repeatUntil: dateOnly(lastDate) },
  });
}

export async function deleteLesson(userId: bigint, tz: string, lessonId: string, scope: 'single' | 'future'): Promise<void> {
  await prismaTransaction(async (tx) => {
    await lockLesson(tx, userId, lessonId);
    const lesson = await tx.lesson.findFirst({
      where: { id: lessonId, userId },
      include: lessonInclude,
    });
    if (!lesson) throw notFound('课程不存在');

    if (scope === 'future' && lesson.seriesId) {
      const all = await tx.lesson.findMany({
        where: { userId, seriesId: lesson.seriesId },
        orderBy: { startAt: 'asc' },
      });
      const anchorDate = localDateOf(lesson.startAt, tz);
      for (const item of all) {
        if (localDateOf(item.startAt, tz) < anchorDate) continue;
        await restoreAllConsumed(tx, userId, item.id);
        await tx.lesson.delete({ where: { id: item.id } });
      }
      await cleanupSeries(tx, userId, tz, lesson.seriesId);
      return;
    }

    await restoreAllConsumed(tx, userId, lesson.id);
    await tx.lesson.delete({ where: { id: lesson.id } });
    if (lesson.seriesId) await cleanupSeries(tx, userId, tz, lesson.seriesId);
  });
}

async function prismaTransaction<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn, { isolationLevel: 'ReadCommitted' });
}

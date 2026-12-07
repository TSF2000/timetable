import { z } from 'zod';
import { CLASS_KINDS, LESSON_FORMATS, LESSON_KINDS, PAYMENT_KINDS, STAGES, SUBJECTS } from './enums';

/** 与 iOS BackupManager.swift 的 DTO 字段名保持 1:1 */

const isoDateTime = z.string().datetime({ offset: true });

export const studentPriceBackupSchema = z.object({
  subject: z.enum(SUBJECTS),
  format: z.enum(LESSON_FORMATS).nullish(),
  classKind: z.enum(CLASS_KINDS).nullish(),
  price: z.number().min(0),
});

export const studentBackupSchema = z.object({
  id: z.string().uuid(),
  name: z.string().max(50),
  stage: z.enum(STAGES),
  note: z.string().max(500).default(''),
  pricePerHour: z.number().min(0),
  paymentMethod: z.string().max(20).default(''),
  createdAt: isoDateTime,
  prices: z.array(studentPriceBackupSchema).default([]),
});

export const participantBackupSchema = z.object({
  studentID: z.string().uuid(),
  order: z.number().int().min(0),
  price: z.number().min(0).default(0),
  consumedPaymentID: z.string().uuid().nullish(),
});

export const lessonBackupSchema = z.object({
  id: z.string().uuid(),
  kind: z.enum(LESSON_KINDS),
  subject: z.enum(SUBJECTS),
  stage: z.enum(STAGES),
  format: z.enum(LESSON_FORMATS),
  classKind: z.enum(CLASS_KINDS),
  startDate: isoDateTime,
  endDate: isoDateTime,
  isCompleted: z.boolean(),
  reminderEnabled: z.boolean(),
  reminderMinutes: z.number().int().min(0).max(1440),
  seriesID: z.string().uuid().nullish(),
  createdAt: isoDateTime,
  participants: z.array(participantBackupSchema),
});

export const paymentBackupSchema = z.object({
  id: z.string().uuid(),
  studentID: z.string().uuid(),
  kind: z.enum(PAYMENT_KINDS),
  subject: z.enum(SUBJECTS).default('vocabulary'),
  format: z.enum(LESSON_FORMATS).default('offline'),
  classKind: z.enum(CLASS_KINDS).default('oneOnOne'),
  unitPrice: z.number().min(0).optional(),
  amount: z.number().min(0),
  lessonCount: z.number().int().min(0),
  remainingLessons: z.number().int().min(0),
  date: isoDateTime,
  note: z.string().max(500).default(''),
});

export const backupFileSchema = z
  .object({
    version: z.number().int(),
    exportedAt: isoDateTime,
    students: z.array(studentBackupSchema),
    lessons: z.array(lessonBackupSchema),
    payments: z.array(paymentBackupSchema),
  })
  .superRefine((file, ctx) => {
    const studentIds = new Set(file.students.map((s) => s.id));
    const paymentIds = new Set(file.payments.map((p) => p.id));
    const paymentStudent = new Map(file.payments.map((p) => [p.id, p.studentID]));
    const lessonIds = new Set<string>();

    for (const p of file.payments) {
      if (!studentIds.has(p.studentID)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `收款 ${p.id} 引用了不存在的学生 ${p.studentID}` });
      }
      if (p.remainingLessons > p.lessonCount) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `收款 ${p.id} 剩余课时大于总课时` });
      }
    }

    for (const l of file.lessons) {
      if (lessonIds.has(l.id)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `课程 ID 重复：${l.id}` });
      }
      lessonIds.add(l.id);
      if (new Date(l.endDate) <= new Date(l.startDate)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: `课程 ${l.id} 结束时间不晚于开始时间` });
      }
      for (const part of l.participants) {
        if (!studentIds.has(part.studentID)) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, message: `课程 ${l.id} 引用了不存在的学生 ${part.studentID}` });
        }
        if (part.consumedPaymentID && !paymentIds.has(part.consumedPaymentID)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `课程 ${l.id} 引用了不存在的收款 ${part.consumedPaymentID}`,
          });
        } else if (
          part.consumedPaymentID &&
          paymentStudent.get(part.consumedPaymentID) !== part.studentID
        ) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `课程 ${l.id} 扣课记录与收款所属学生不一致`,
          });
        }
      }
    }
  });

export type StudentPriceBackup = z.infer<typeof studentPriceBackupSchema>;
export type StudentBackup = z.infer<typeof studentBackupSchema>;
export type ParticipantBackup = z.infer<typeof participantBackupSchema>;
export type LessonBackup = z.infer<typeof lessonBackupSchema>;
export type PaymentBackup = z.infer<typeof paymentBackupSchema>;
export type BackupFile = z.infer<typeof backupFileSchema>;

import { z } from 'zod';
import {
  CLASS_KINDS,
  LESSON_FORMATS,
  LESSON_KINDS,
  PAYMENT_KINDS,
  PAYMENT_METHODS,
  STAGES,
  SUBJECTS,
} from './enums';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式应为 YYYY-MM-DD');
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, '时间格式应为 HH:mm');
const uuid = z.string().uuid('ID 格式不正确');
// 课程块风格编号 0–11；老数据为 null，由前端按学生 ID 稳定哈希取值
const studentStyle = z.number().int().min(0).max(11);

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,32}$/, '账号为 3–32 位字母、数字或下划线');

export const loginSchema = z.object({
  username: usernameSchema,
  password: z.string().min(1).max(72),
});

export const updateMeSchema = z.object({
  displayName: z.string().trim().max(64).optional(),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(255)
    .refine((value) => value === '' || z.string().email().safeParse(value).success, '邮箱格式不正确')
    .optional(),
  timezone: z.string().max(64).optional(),
  defaultReminderMinutes: z.number().int().min(0).max(1440).optional(),
});

export const adminCreateUserSchema = z.object({
  username: usernameSchema,
  password: z.string().min(8, '密码至少 8 位').max(72),
  displayName: z.string().trim().max(64).optional().default(''),
  role: z.enum(['admin', 'teacher']).default('teacher'),
});

export const adminResetPasswordSchema = z.object({
  password: z.string().min(8, '密码至少 8 位').max(72),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(72),
  newPassword: z.string().min(8, '新密码至少 8 位').max(72),
});

export const studentCreateSchema = z.object({
  name: z.string().trim().min(1, '姓名不能为空').max(50),
  stage: z.enum(STAGES),
  note: z.string().trim().max(500).optional().default(''),
  pricePerHour: z.number().min(0).max(999999).optional().default(0),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().default('微信'),
  style: studentStyle.nullable().optional(),
});

export const studentUpdateSchema = studentCreateSchema.partial();

export const studentPriceItemSchema = z
  .object({
    subject: z.enum(SUBJECTS),
    format: z.enum(LESSON_FORMATS).nullish(),
    classKind: z.enum(CLASS_KINDS).nullish(),
    price: z.number().min(0).max(999999),
  })
  .refine((v) => !v.classKind || !!v.format, {
    message: '指定班型时必须同时指定线上/线下形式',
    path: ['classKind'],
  });

export const studentPricesUpdateSchema = z
  .object({
    prices: z.array(studentPriceItemSchema).max(100),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    for (const item of value.prices) {
      const key = `${item.subject}|${item.format ?? ''}|${item.classKind ?? ''}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '价目表存在重复的课程类型',
          path: ['prices'],
        });
        return;
      }
      seen.add(key);
    }
  });

export const paymentCreateSchema = z
  .object({
    studentId: uuid,
    kind: z.enum(PAYMENT_KINDS),
    subject: z.enum(SUBJECTS),
    format: z.enum(LESSON_FORMATS),
    classKind: z.enum(CLASS_KINDS),
    unitPrice: z.number().min(0).max(999999),
    amount: z.number().min(0).max(99999999).optional(),
    lessonCount: z.number().int().min(0).max(10000).optional().default(0),
    date: z.string().datetime({ offset: true }),
    paymentMethod: z.string().max(20).optional().default(''),
    note: z.string().trim().max(500).optional().default(''),
  })
  .refine((v) => v.kind !== 'package' || v.lessonCount > 0, {
    message: '套餐课时数必须大于 0',
    path: ['lessonCount'],
  })
  .refine((v) => v.kind !== 'single' || v.amount !== undefined, {
    message: '单次收款需要填写金额',
    path: ['amount'],
  });

export const paymentUpdateSchema = z.object({
  subject: z.enum(SUBJECTS).optional(),
  format: z.enum(LESSON_FORMATS).optional(),
  classKind: z.enum(CLASS_KINDS).optional(),
  unitPrice: z.number().min(0).max(999999).optional(),
  amount: z.number().min(0).max(99999999).optional(),
  lessonCount: z.number().int().min(0).max(10000).optional(),
  date: z.string().datetime({ offset: true }).optional(),
  paymentMethod: z.string().max(20).optional(),
  note: z.string().trim().max(500).optional(),
});

export const lessonBaseSchema = z.object({
  students: z.array(uuid).min(1, '至少选择一位学生'),
  kind: z.enum(LESSON_KINDS),
  subject: z.enum(SUBJECTS),
  stage: z.enum(STAGES),
  format: z.enum(LESSON_FORMATS),
  classKind: z.enum(CLASS_KINDS),
  date: isoDate,
  startTime: hhmm,
  endTime: hhmm,
  reminderEnabled: z.boolean().optional().default(true),
  reminderMinutes: z.number().int().min(0).max(1440).optional().default(15),
  isCompleted: z.boolean().optional().default(false),
});

export const lessonCreateSchema = lessonBaseSchema
  .extend({
    repeat: z
      .object({
        enabled: z.boolean(),
        until: isoDate.optional(),
      })
      .optional(),
  })
  .refine((v) => v.endTime > v.startTime, {
    message: '结束时间需要晚于开始时间',
    path: ['endTime'],
  })
  .refine((v) => !v.repeat?.enabled || !!v.repeat.until, {
    message: '请选择重复结束日期',
    path: ['repeat', 'until'],
  });

export const lessonUpdateSchema = lessonBaseSchema
  .partial()
  .extend({
    scope: z.enum(['single', 'future']).optional().default('single'),
    repeatUntil: isoDate.optional(),
  })
  .refine((v) => !v.startTime || !v.endTime || v.endTime > v.startTime, {
    message: '结束时间需要晚于开始时间',
    path: ['endTime'],
  });

export const completeLessonSchema = z.object({
  completed: z.boolean(),
});

export const statsQuerySchema = z.object({
  from: isoDate,
  to: isoDate,
  studentId: uuid.optional(),
  stage: z.enum(STAGES).optional(),
  subject: z.enum(SUBJECTS).optional(),
  kind: z.enum(LESSON_KINDS).optional(),
  format: z.enum(LESSON_FORMATS).optional(),
  classKind: z.enum(CLASS_KINDS).optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type AdminCreateUserInput = z.infer<typeof adminCreateUserSchema>;
export type StudentCreateInput = z.infer<typeof studentCreateSchema>;
export type StudentPriceItemInput = z.infer<typeof studentPriceItemSchema>;
export type StudentPricesUpdateInput = z.infer<typeof studentPricesUpdateSchema>;
export type PaymentCreateInput = z.infer<typeof paymentCreateSchema>;
export type PaymentUpdateInput = z.infer<typeof paymentUpdateSchema>;
export type LessonCreateInput = z.infer<typeof lessonCreateSchema>;
export type LessonUpdateInput = z.infer<typeof lessonUpdateSchema>;
export type StatsQuery = z.infer<typeof statsQuerySchema>;

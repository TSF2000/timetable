import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  COOKIE_SECURE: z
    .string()
    .optional()
    .default('false')
    .transform((v) => v === 'true'),
  SESSION_SECRET: z.string().min(16),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  VAPID_PUBLIC_KEY: z.string().optional().default(''),
  VAPID_PRIVATE_KEY: z.string().optional().default(''),
  VAPID_SUBJECT: z.string().optional().default('mailto:teacher@example.com'),
  BACKUP_DIR: z.string().default('./backups'),
  WEB_DIST: z.string().default('../web/dist'),
  RUN_WORKER: z
    .string()
    .optional()
    .default('true')
    .transform((v) => v !== 'false'),
  TZ: z.string().default('Asia/Shanghai'),
  LOG_LEVEL: z.string().default('info'),
  LOG_DIR: z.string().default('../../logs'),
  LOG_RETENTION_DAYS: z.coerce.number().int().positive().default(90),
  LOG_REQUESTS: z
    .string()
    .optional()
    .default('0')
    .transform((v) => v === '1' || v === 'true'),
  SEED_EMAIL: z.string().optional().default('teacher@example.com'),
  SEED_PASSWORD: z.string().optional().default('password123'),
});

export const env = schema.parse(process.env);
export const isProd = process.env.NODE_ENV === 'production';

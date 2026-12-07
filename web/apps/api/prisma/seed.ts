import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

const prisma = new PrismaClient();

const email = (process.env.SEED_EMAIL ?? 'teacher@example.com').trim().toLowerCase();
const password = process.env.SEED_PASSWORD ?? 'password123';

const existing = await prisma.user.findUnique({ where: { email } });
if (existing) {
  console.log(`seed: user ${email} already exists (id=${existing.id})`);
} else {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
      displayName: '老师',
      role: 'admin',
      timezone: process.env.TZ ?? 'Asia/Shanghai',
    },
  });
  console.log(`seed: created ${email} / ${password} (id=${user.id})`);
}

await prisma.$disconnect();

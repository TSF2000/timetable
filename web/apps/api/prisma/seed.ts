import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { hash } from '@node-rs/argon2';

const prisma = new PrismaClient();

const rawUsername = (process.env.SEED_USERNAME ?? 'Kozume').trim();
const email = (process.env.SEED_EMAIL ?? 'kozume@midocean.com').trim().toLowerCase();
const password = process.env.SEED_PASSWORD ?? '';

if (!password) {
  console.error('seed: SEED_PASSWORD 不能为空，请通过环境变量提供初始密码');
  process.exit(1);
}

const username = rawUsername.toLowerCase();
if (!/^[a-z0-9_]{3,32}$/.test(username)) {
  console.error('seed: SEED_USERNAME 需为 3–32 位字母、数字或下划线');
  process.exit(1);
}

const existing = await prisma.user.findUnique({ where: { username } });
if (existing) {
  console.log(`seed: user ${username} already exists (id=${existing.id})，跳过，不重置密码`);
} else {
  const user = await prisma.user.create({
    data: {
      username,
      email,
      passwordHash: await hash(password, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
      displayName: rawUsername || username,
      role: 'admin',
      mustChangePassword: true,
      timezone: process.env.TZ ?? 'Asia/Shanghai',
    },
  });
  console.log(`seed: created ${username} (id=${user.id})，首次登录需修改密码`);
}

await prisma.$disconnect();

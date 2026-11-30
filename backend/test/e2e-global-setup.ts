import { execSync } from 'child_process';
import path from 'path';

import { PrismaClient, RoleName } from '@prisma/client';
import * as argon2 from 'argon2';

import {
  assertE2eDatabase,
  assertE2eDatabaseUrl,
  E2E_USERS,
} from './e2e-env';

const backendDir = path.resolve(__dirname, '..');

function assertRequiredEnvironment(): void {
  assertE2eDatabaseUrl();

  if (!process.env.JWT_SECRET?.trim()) {
    throw new Error('Missing required E2E environment variable: JWT_SECRET');
  }
}

async function ensureRoles(prisma: PrismaClient): Promise<void> {
  for (const roleName of Object.values(RoleName)) {
    await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName },
    });
  }
}

async function ensureE2eUsers(prisma: PrismaClient): Promise<void> {
  for (const credentials of Object.values(E2E_USERS)) {
    const role = await prisma.role.findUniqueOrThrow({
      where: { name: credentials.role },
    });

    await prisma.user.upsert({
      where: { email: credentials.email },
      update: {
        fullName: credentials.fullName,
        passwordHash: await argon2.hash(credentials.password),
        roleId: role.id,
      },
      create: {
        email: credentials.email,
        fullName: credentials.fullName,
        passwordHash: await argon2.hash(credentials.password),
        roleId: role.id,
      },
    });
  }
}

export default async function setup(): Promise<void> {
  assertRequiredEnvironment();

  const prisma = new PrismaClient();

  try {
    await assertE2eDatabase(prisma);

    execSync('npx prisma migrate deploy', {
      cwd: backendDir,
      env: process.env,
      stdio: 'inherit',
    });

    await assertE2eDatabase(prisma);
    await ensureRoles(prisma);
    await ensureE2eUsers(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

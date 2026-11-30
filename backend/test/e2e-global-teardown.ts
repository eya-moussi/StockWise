import { PrismaClient } from '@prisma/client';

import { assertE2eDatabase, assertE2eDatabaseUrl } from './e2e-env';

export default async function teardown(): Promise<void> {
  assertE2eDatabaseUrl();

  const prisma = new PrismaClient();

  try {
    await assertE2eDatabase(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

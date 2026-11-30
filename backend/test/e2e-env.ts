import { PrismaClient, RoleName } from '@prisma/client';

export const EXPECTED_E2E_DATABASE_URL =
  'postgresql://stockwise_e2e@127.0.0.1:5437/stockwise_e2e?schema=public';

export const E2E_USERS = {
  ADMIN: {
    email: 'e2e-admin@stockwise.test',
    password: 'E2eAdmin123!',
    fullName: 'E2E Administrator',
    role: RoleName.ADMIN,
  },
  STOCK_MANAGER: {
    email: 'e2e-stock-manager@stockwise.test',
    password: 'E2eManager123!',
    fullName: 'E2E Stock Manager',
    role: RoleName.STOCK_MANAGER,
  },
  VIEWER: {
    email: 'e2e-viewer@stockwise.test',
    password: 'E2eViewer123!',
    fullName: 'E2E Viewer',
    role: RoleName.VIEWER,
  },
} as const;

export type E2eRole = keyof typeof E2E_USERS;

export function assertE2eDatabaseUrl(): void {
  if (process.env.DATABASE_URL !== EXPECTED_E2E_DATABASE_URL) {
    throw new Error(
      `Refusing to run E2E tests against DATABASE_URL=${String(
        process.env.DATABASE_URL,
      )}. Expected ${EXPECTED_E2E_DATABASE_URL}`,
    );
  }
}

export async function assertE2eDatabase(prisma: PrismaClient): Promise<void> {
  const rows = await prisma.$queryRaw<
    Array<{ database: string; databaseUser: string }>
  >`
    SELECT current_database()::text AS "database",
           current_user::text AS "databaseUser"
  `;

  const identity = rows[0];

  if (
    !identity ||
    identity.database !== 'stockwise_e2e' ||
    identity.databaseUser !== 'stockwise_e2e'
  ) {
    throw new Error(
      `Refusing to run E2E tests against database identity ${JSON.stringify(
        identity,
      )}`,
    );
  }
}

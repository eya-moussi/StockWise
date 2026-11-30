import { randomUUID } from 'crypto';
import { INestApplication } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';

import { PrismaService } from '../src/prisma/prisma.service';
import { E2E_LOGIN_MARKER_HEADER } from './e2e-login-audit-marker.interceptor';
import { E2E_USERS } from './e2e-env';
import type { E2eRole } from './e2e-env';
import type { E2eFixtures } from './e2e-fixtures';

export { E2E_USERS };
export type { E2eRole };

export function authHeader(token: string): { Authorization: string } {
  return { Authorization: `Bearer ${token}` };
}

export async function login(
  app: INestApplication,
  role: E2eRole,
  owner: E2eFixtures,
): Promise<string> {
  const credentials = E2E_USERS[role];
  const prisma = app.get(PrismaService);
  const marker = `e2e-login-${randomUUID()}@marker.invalid`;

  const response = await request(app.getHttpServer())
    .post('/api/v1/auth/login')
    .set(E2E_LOGIN_MARKER_HEADER, marker)
    .send({
      email: credentials.email,
      password: credentials.password,
    })
    .expect(200);

  const ownedAuditLogs = await prisma.auditLog.findMany({
    where: {
      action: 'POST',
      entity: '/api/v1/auth/login',
      userEmail: marker,
    },
    select: { id: true },
    orderBy: { id: 'asc' },
  });

  owner.registerLoginAuditLogIds(
    ownedAuditLogs.map((auditLog) => auditLog.id),
  );

  const token = response.body?.access_token;

  if (typeof token !== 'string' || token.length === 0) {
    throw new Error(`E2E login did not return a token for role ${role}`);
  }

  return token;
}

export async function getE2eUser(
  prisma: PrismaClient,
  role: E2eRole,
) {
  return prisma.user.findUniqueOrThrow({
    where: { email: E2E_USERS[role].email },
  });
}

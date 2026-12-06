import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import {
  AlertStatus,
  MovementDirection as PrismaMovementDirection,
  StockMovementType as PrismaStockMovementType,
} from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, E2E_USERS, getE2eUser, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

type CountLine = {
  id: number;
  discrepancy: number;
};

type InventoryCountResponse = {
  id: number;
  status: string;
  lines: CountLine[];
};

type AlertResponse = {
  id: number;
  status: AlertStatus;
  processedById: number | null;
};

type ErrorResponse = {
  status: number;
  body: {
    message?: string;
    statusCode?: number;
  };
};

function expectForbidden(response: ErrorResponse): void {
  expect(response.status).toBe(403);
  expect(response.body.message).toBe('Insufficient role');
}

function expectUnauthorized(response: ErrorResponse): void {
  expect(response.status).toBe(401);
  expect(response.body.statusCode).toBe(401);
}

const anyNumber: unknown = expect.any(Number);
const anyArray: unknown = expect.any(Array);

describe('RBAC permissions (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let managerToken: string;
  let viewerToken: string;
  let managerUserId: number;
  let viewerUserId: number;
  let productId: number;
  let warehouseId: number;
  let secondWarehouseId: number;

  const suiteStartedAt = new Date();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = (await createE2eApp(moduleRef)) as INestApplication<Server>;
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'rbac-permissions', 'STOCK_MANAGER');

    managerToken = await login(app, 'STOCK_MANAGER', fixtures);
    viewerToken = await login(app, 'VIEWER', fixtures);
    managerUserId = (await getE2eUser(prisma, 'STOCK_MANAGER')).id;
    viewerUserId = (await getE2eUser(prisma, 'VIEWER')).id;

    productId = await fixtures.createProduct({ suffix: 'rbac-product' });
    warehouseId = await fixtures.createWarehouse({ suffix: 'rbac-warehouse' });
    secondWarehouseId = await fixtures.createWarehouse({
      suffix: 'rbac-warehouse-2',
    });
    await fixtures.createStockLevel(productId, warehouseId, 10);
  });

  afterAll(async () => {
    try {
      if (fixtures) {
        await fixtures.cleanup();
      }
    } finally {
      if (app) {
        await app.close();
      }

      if (prisma) {
        await prisma.$disconnect();
      }
    }
  });

  async function createOwnedAlert(label: string): Promise<number> {
    const movement = await prisma.stockMovement.create({
      data: {
        type: PrismaStockMovementType.IN,
        direction: PrismaMovementDirection.IN,
        quantity: 1,
        productId,
        warehouseId,
        reference: `${fixtures.suffix}-${label}`,
        createdById: managerUserId,
      },
    });

    const alert = await prisma.alert.create({
      data: {
        movementId: movement.id,
        score: 1,
        threshold: 0.5,
        modelVersion: 'rbac-e2e',
        isAnomaly: true,
        status: AlertStatus.TO_VERIFY,
      },
    });

    return alert.id;
  }

  async function registerReviewAuditLog(alertId: number): Promise<void> {
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        action: 'PATCH',
        entity: '/api/v1/alerts/:id/review',
        entityId: alertId,
        userEmail: E2E_USERS.STOCK_MANAGER.email,
        createdAt: { gte: suiteStartedAt },
      },
      select: { id: true },
    });

    fixtures.registerLoginAuditLogIds(auditLogs.map((auditLog) => auditLog.id));
  }

  describe('STOCK_MANAGER write permissions', () => {
    it('creates, updates, and validates an inventory count', async () => {
      const createResponse = await request(app.getHttpServer())
        .post('/api/v1/inventory-counts')
        .set(authHeader(managerToken))
        .send({
          warehouseId,
          lines: [{ productId, countedQty: 10 }],
        })
        .expect(201);

      const count = createResponse.body as InventoryCountResponse;
      fixtures.registerInventoryCount(count.id);
      expect(count.status).toBe('DRAFT');

      const line = count.lines[0];
      const updateResponse = await request(app.getHttpServer())
        .patch(`/api/v1/inventory-counts/line/${line.id}`)
        .set(authHeader(managerToken))
        .send({ countedQty: 12, justification: 'rbac cycle count' })
        .expect(200);

      expect(updateResponse.body).toMatchObject({
        id: line.id,
        countedQty: 12,
        discrepancy: 2,
        justification: 'rbac cycle count',
      });

      const validateResponse = await request(app.getHttpServer())
        .patch(`/api/v1/inventory-counts/${count.id}/validate`)
        .set(authHeader(managerToken))
        .expect(200);

      const validatedBody = validateResponse.body as InventoryCountResponse;
      expect(validatedBody.status).toBe('VALIDATED');

      const persisted = await prisma.inventoryCount.findUniqueOrThrow({
        where: { id: count.id },
      });
      expect(persisted.status).toBe('VALIDATED');
      expect(persisted.validatedAt).not.toBeNull();
    });

    it('reviews an anomaly alert', async () => {
      const alertId = await createOwnedAlert('manager-review');

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/alerts/${alertId}/review`)
        .set(authHeader(managerToken))
        .send({ status: AlertStatus.CONFIRMED, comment: 'rbac review' })
        .expect(200);

      const alert = response.body as AlertResponse;
      expect(alert.status).toBe(AlertStatus.CONFIRMED);
      expect(alert.processedById).toBe(managerUserId);

      await registerReviewAuditLog(alertId);

      const persisted = await prisma.alert.findUniqueOrThrow({
        where: { id: alertId },
      });
      expect(persisted.status).toBe(AlertStatus.CONFIRMED);
      expect(persisted.processedById).toBe(managerUserId);
    });
  });

  describe('VIEWER read permissions', () => {
    it('can read stock levels and low-stock levels', async () => {
      const stockLevels = await request(app.getHttpServer())
        .get('/api/v1/stock-levels')
        .set(authHeader(viewerToken))
        .expect(200);

      expect(Array.isArray(stockLevels.body)).toBe(true);

      const lowStock = await request(app.getHttpServer())
        .get('/api/v1/stock-levels/low-stock')
        .set(authHeader(viewerToken))
        .expect(200);

      expect(Array.isArray(lowStock.body)).toBe(true);
    });

    it('can read dashboard movements', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/stock-movements/dashboard')
        .set(authHeader(viewerToken))
        .expect(200);

      expect(response.body).toMatchObject({
        data: anyArray,
        total: anyNumber,
      });
    });
  });

  describe('VIEWER write restrictions', () => {
    it('is denied an inventory count create', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/v1/inventory-counts')
        .set(authHeader(viewerToken))
        .send({
          warehouseId,
          lines: [{ productId, countedQty: 11 }],
        })
        .expect(403);

      expectForbidden(response);
    });

    it('is denied alert review', async () => {
      const alertId = await createOwnedAlert('viewer-denied');

      const response = await request(app.getHttpServer())
        .patch(`/api/v1/alerts/${alertId}/review`)
        .set(authHeader(viewerToken))
        .send({ status: AlertStatus.NORMAL, comment: 'rbac denied' })
        .expect(403);

      expectForbidden(response);

      const persisted = await prisma.alert.findUniqueOrThrow({
        where: { id: alertId },
      });
      expect(persisted.status).toBe(AlertStatus.TO_VERIFY);
      expect(persisted.processedById).toBeNull();
    });

    it('is denied every stock-movement write route', async () => {
      const writeAttempts = [
        {
          path: '/api/v1/stock-movements',
          externalReference: `${fixtures.suffix}-viewer-create`,
          body: {
            type: 'IN',
            quantity: 1,
            productId,
            warehouseId,
            externalReference: `${fixtures.suffix}-viewer-create`,
          },
        },
        {
          path: '/api/v1/stock-movements/in',
          externalReference: `${fixtures.suffix}-viewer-in`,
          body: {
            quantity: 1,
            productId,
            warehouseId,
            externalReference: `${fixtures.suffix}-viewer-in`,
          },
        },
        {
          path: '/api/v1/stock-movements/out',
          externalReference: `${fixtures.suffix}-viewer-out`,
          body: {
            quantity: 1,
            productId,
            warehouseId,
            externalReference: `${fixtures.suffix}-viewer-out`,
          },
        },
        {
          path: '/api/v1/stock-movements/transfer',
          externalReference: `${fixtures.suffix}-viewer-transfer`,
          body: {
            quantity: 1,
            productId,
            fromWarehouseId: warehouseId,
            toWarehouseId: secondWarehouseId,
            externalReference: `${fixtures.suffix}-viewer-transfer`,
          },
        },
        {
          path: '/api/v1/stock-movements/correction',
          externalReference: `${fixtures.suffix}-viewer-correction`,
          body: {
            quantity: 1,
            direction: 'OUT',
            productId,
            warehouseId,
            externalReference: `${fixtures.suffix}-viewer-correction`,
          },
        },
        {
          path: '/api/v1/stock-movements/return',
          externalReference: `${fixtures.suffix}-viewer-return`,
          body: {
            type: 'RETURN_CLIENT',
            quantity: 1,
            productId,
            warehouseId,
            externalReference: `${fixtures.suffix}-viewer-return`,
          },
        },
      ];

      for (const attempt of writeAttempts) {
        const response = await request(app.getHttpServer())
          .post(attempt.path)
          .set(authHeader(viewerToken))
          .send(attempt.body)
          .expect(403);

        expectForbidden(response);
        expect(
          await prisma.stockMovement.count({
            where: { externalReference: attempt.externalReference },
          }),
        ).toBe(0);
      }
    });
  });

  describe('Bearer token failures', () => {
    it('rejects a missing Bearer token on a protected route', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/stock-levels')
        .expect(401);

      expectUnauthorized(response);
    });

    it('rejects an invalid Bearer token on a protected route', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/stock-levels')
        .set('Authorization', 'Bearer invalid-token')
        .expect(401);

      expectUnauthorized(response);
    });
  });

  describe('ADMIN-only routes', () => {
    it('returns 403 for non-ADMIN users on user-management and audit-log routes', async () => {
      for (const token of [viewerToken, managerToken]) {
        const userManagementRequests = [
          () =>
            request(app.getHttpServer())
              .get('/api/v1/users')
              .set(authHeader(token)),
          () =>
            request(app.getHttpServer())
              .get(`/api/v1/users/${viewerUserId}`)
              .set(authHeader(token)),
          () =>
            request(app.getHttpServer())
              .patch(`/api/v1/users/${viewerUserId}`)
              .set(authHeader(token))
              .send({ fullName: 'RBAC denied' }),
          () =>
            request(app.getHttpServer())
              .patch(`/api/v1/users/${viewerUserId}/role`)
              .set(authHeader(token))
              .send({ roleId: 1 }),
          () =>
            request(app.getHttpServer())
              .delete(`/api/v1/users/${viewerUserId}`)
              .set(authHeader(token)),
        ];

        for (const buildRequest of userManagementRequests) {
          const response = await buildRequest().expect(403);
          expectForbidden(response);
        }

        const auditLogsResponse = await request(app.getHttpServer())
          .get('/api/v1/audit-logs')
          .set(authHeader(token))
          .expect(403);

        expectForbidden(auditLogsResponse);
      }
    });
  });
});

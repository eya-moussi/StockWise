import { randomUUID } from 'crypto';

import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import {
  MovementDirection as PrismaMovementDirection,
  StockMovementType as PrismaStockMovementType,
} from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, E2E_USERS, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

type MovementResponse = {
  id: number;
  type: string;
  direction: string;
  quantity: number;
  reference: string;
  externalReference: string | null;
  productId: number;
  warehouseId: number;
  reason: string | null;
  relatedMovementId: number | null;
};

type TransferResponse = {
  outMovement: MovementResponse;
  inMovement: MovementResponse;
};

const REFERENCE_PATTERN = /^(ENT|SOR|TRF|RCL|RFS|COR)-\d{4}-\d{6}(-(OUT|IN))?$/;

describe('Stock movement lifecycle (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let token: string;

  const suiteStartedAt = new Date();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = (await createE2eApp(moduleRef)) as INestApplication<Server>;
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'stock-movements-lifecycle', 'ADMIN');

    token = await login(app, 'ADMIN', fixtures);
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

  function uniqueExternalReference(label: string): string {
    return `${label}-${randomUUID()}`;
  }

  async function createStockContext(
    quantity: number,
    suffix: string,
  ): Promise<{ productId: number; warehouseId: number }> {
    const productId = await fixtures.createProduct({
      suffix: `${suffix}-product`,
    });
    const warehouseId = await fixtures.createWarehouse({
      suffix: `${suffix}-warehouse`,
    });

    await fixtures.createStockLevel(productId, warehouseId, quantity);

    return { productId, warehouseId };
  }

  async function readStock(
    productId: number,
    warehouseId: number,
  ): Promise<number> {
    const level = await prisma.stockLevel.findUnique({
      where: {
        productId_warehouseId: { productId, warehouseId },
      },
    });

    expect(level).not.toBeNull();
    return level?.quantity ?? -1;
  }

  async function findMovement(id: number) {
    return prisma.stockMovement.findUniqueOrThrow({ where: { id } });
  }

  function countMovements(externalReference: string): Promise<number> {
    return prisma.stockMovement.count({ where: { externalReference } });
  }

  async function registerTransferAuditLogs(): Promise<void> {
    // A transfer response has no top-level id, so AuditInterceptor writes a
    // null entityId. Register those rows for fixture-owned audit cleanup.
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        entity: '/api/v1/stock-movements/transfer',
        entityId: null,
        userEmail: E2E_USERS.ADMIN.email,
        createdAt: { gte: suiteStartedAt },
      },
      select: { id: true },
    });

    fixtures.registerLoginAuditLogIds(auditLogs.map((log) => log.id));
  }

  it('persists an IN movement and increases stock', async () => {
    const { productId, warehouseId } = await createStockContext(10, 'in');
    const externalReference = uniqueExternalReference('in');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/in')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 4, externalReference })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'IN',
      direction: 'IN',
      quantity: 4,
      productId,
      warehouseId,
      externalReference,
    });
    expect(movement.reference).toMatch(REFERENCE_PATTERN);
    expect(movement.reference.startsWith('ENT-')).toBe(true);
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.IN,
      direction: PrismaMovementDirection.IN,
      quantity: 4,
      productId,
      warehouseId,
      reference: movement.reference,
      externalReference,
    });
    expect(await readStock(productId, warehouseId)).toBe(14);
  });

  it('persists an OUT movement and decreases stock', async () => {
    const { productId, warehouseId } = await createStockContext(10, 'out');
    const externalReference = uniqueExternalReference('out');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/out')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 3, externalReference })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'OUT',
      direction: 'OUT',
      quantity: 3,
      productId,
      warehouseId,
      externalReference,
    });
    expect(movement.reference.startsWith('SOR-')).toBe(true);
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.OUT,
      direction: PrismaMovementDirection.OUT,
      quantity: 3,
      productId,
      warehouseId,
      reference: movement.reference,
      externalReference,
    });
    expect(await readStock(productId, warehouseId)).toBe(7);
  });

  it('rejects insufficient OUT without changing stock or creating a movement', async () => {
    const { productId, warehouseId } = await createStockContext(
      2,
      'out-insufficient',
    );
    const externalReference = uniqueExternalReference('out-insufficient');

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements/out')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 3, externalReference })
      .expect(400);

    expect(await readStock(productId, warehouseId)).toBe(2);
    expect(await countMovements(externalReference)).toBe(0);
  });

  it('persists linked TRANSFER movements and updates both warehouses', async () => {
    const productId = await fixtures.createProduct({
      suffix: 'transfer-product',
    });
    const fromWarehouseId = await fixtures.createWarehouse({
      suffix: 'transfer-from',
    });
    const toWarehouseId = await fixtures.createWarehouse({
      suffix: 'transfer-to',
    });
    await fixtures.createStockLevel(productId, fromWarehouseId, 10);

    const externalReference = uniqueExternalReference('transfer');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/transfer')
      .set(authHeader(token))
      .send({
        productId,
        fromWarehouseId,
        toWarehouseId,
        quantity: 4,
        externalReference,
      })
      .expect(201);

    const { outMovement, inMovement } = response.body as TransferResponse;

    expect(outMovement).toMatchObject({
      type: 'TRANSFER',
      direction: 'OUT',
      quantity: 4,
      productId,
      warehouseId: fromWarehouseId,
      externalReference,
    });
    expect(inMovement).toMatchObject({
      type: 'TRANSFER',
      direction: 'IN',
      quantity: 4,
      productId,
      warehouseId: toWarehouseId,
      externalReference,
    });
    expect(outMovement.reference).toMatch(/-OUT$/);
    expect(inMovement.reference).toMatch(/-IN$/);
    expect(outMovement.reference.startsWith('TRF-')).toBe(true);
    expect(outMovement.relatedMovementId).toBe(inMovement.id);
    expect(inMovement.relatedMovementId).toBe(outMovement.id);

    expect(await findMovement(outMovement.id)).toMatchObject({
      type: PrismaStockMovementType.TRANSFER,
      direction: PrismaMovementDirection.OUT,
      quantity: 4,
      productId,
      warehouseId: fromWarehouseId,
      reference: outMovement.reference,
      externalReference,
      relatedMovementId: inMovement.id,
    });
    expect(await findMovement(inMovement.id)).toMatchObject({
      type: PrismaStockMovementType.TRANSFER,
      direction: PrismaMovementDirection.IN,
      quantity: 4,
      productId,
      warehouseId: toWarehouseId,
      reference: inMovement.reference,
      externalReference,
      relatedMovementId: outMovement.id,
    });
    expect(await readStock(productId, fromWarehouseId)).toBe(6);
    expect(await readStock(productId, toWarehouseId)).toBe(4);

    await registerTransferAuditLogs();
  });

  it('persists an IN CORRECTION and increases stock', async () => {
    const { productId, warehouseId } = await createStockContext(
      10,
      'correction-positive',
    );
    const externalReference = uniqueExternalReference('correction-positive');
    const reason = 'found extra stock';

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/correction')
      .set(authHeader(token))
      .send({
        productId,
        warehouseId,
        quantity: 3,
        direction: 'IN',
        externalReference,
        reason,
      })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'CORRECTION',
      direction: 'IN',
      quantity: 3,
      productId,
      warehouseId,
      externalReference,
      reason,
    });
    expect(movement.reference.startsWith('COR-')).toBe(true);
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.CORRECTION,
      direction: PrismaMovementDirection.IN,
      quantity: 3,
      productId,
      warehouseId,
      reference: movement.reference,
      externalReference,
      reason,
    });
    expect(await readStock(productId, warehouseId)).toBe(13);
  });

  it('persists an OUT CORRECTION and decreases stock', async () => {
    const { productId, warehouseId } = await createStockContext(
      10,
      'correction-negative',
    );
    const externalReference = uniqueExternalReference('correction-negative');
    const reason = 'damaged stock';

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/correction')
      .set(authHeader(token))
      .send({
        productId,
        warehouseId,
        quantity: 2,
        direction: 'OUT',
        externalReference,
        reason,
      })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'CORRECTION',
      direction: 'OUT',
      quantity: 2,
      productId,
      warehouseId,
      externalReference,
      reason,
    });
    expect(movement.reference.startsWith('COR-')).toBe(true);
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.CORRECTION,
      direction: PrismaMovementDirection.OUT,
      quantity: 2,
      productId,
      warehouseId,
      reference: movement.reference,
      externalReference,
      reason,
    });
    expect(await readStock(productId, warehouseId)).toBe(8);
  });
});

import { randomUUID } from 'crypto';

import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { StockMovementType as PrismaStockMovementType } from '@prisma/client';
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
  quantity: number;
  productId: number;
  warehouseId: number;
  reference: string | null;
  reason: string | null;
  relatedMovementId: number | null;
};

type TransferResponse = {
  outMovement: MovementResponse;
  inMovement: MovementResponse;
};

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

  function uniqueReference(label: string): string {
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

  function countMovements(reference: string): Promise<number> {
    return prisma.stockMovement.count({ where: { reference } });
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
    const reference = uniqueReference('in');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/in')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 4, reference })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'IN',
      quantity: 4,
      productId,
      warehouseId,
      reference,
    });
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.IN,
      quantity: 4,
      productId,
      warehouseId,
      reference,
    });
    expect(await readStock(productId, warehouseId)).toBe(14);
  });

  it('persists an OUT movement and decreases stock', async () => {
    const { productId, warehouseId } = await createStockContext(10, 'out');
    const reference = uniqueReference('out');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/out')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 3, reference })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'OUT',
      quantity: 3,
      productId,
      warehouseId,
      reference,
    });
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.OUT,
      quantity: 3,
      productId,
      warehouseId,
      reference,
    });
    expect(await readStock(productId, warehouseId)).toBe(7);
  });

  it('rejects insufficient OUT without changing stock or creating a movement', async () => {
    const { productId, warehouseId } = await createStockContext(
      2,
      'out-insufficient',
    );
    const reference = uniqueReference('out-insufficient');

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements/out')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 3, reference })
      .expect(400);

    expect(await readStock(productId, warehouseId)).toBe(2);
    expect(await countMovements(reference)).toBe(0);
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

    const reference = uniqueReference('transfer');

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/transfer')
      .set(authHeader(token))
      .send({
        productId,
        fromWarehouseId,
        toWarehouseId,
        quantity: 4,
        reference,
      })
      .expect(201);

    const { outMovement, inMovement } = response.body as TransferResponse;

    expect(outMovement).toMatchObject({
      type: 'TRANSFER',
      quantity: 4,
      productId,
      warehouseId: fromWarehouseId,
      reference,
    });
    expect(inMovement).toMatchObject({
      type: 'TRANSFER',
      quantity: 4,
      productId,
      warehouseId: toWarehouseId,
      reference,
    });
    expect(outMovement.relatedMovementId).toBe(inMovement.id);
    expect(inMovement.relatedMovementId).toBe(outMovement.id);

    expect(await findMovement(outMovement.id)).toMatchObject({
      type: PrismaStockMovementType.TRANSFER,
      quantity: 4,
      productId,
      warehouseId: fromWarehouseId,
      reference,
      relatedMovementId: inMovement.id,
    });
    expect(await findMovement(inMovement.id)).toMatchObject({
      type: PrismaStockMovementType.TRANSFER,
      quantity: 4,
      productId,
      warehouseId: toWarehouseId,
      reference,
      relatedMovementId: outMovement.id,
    });
    expect(await readStock(productId, fromWarehouseId)).toBe(6);
    expect(await readStock(productId, toWarehouseId)).toBe(4);

    await registerTransferAuditLogs();
  });

  it('persists a positive CORRECTION and increases stock', async () => {
    const { productId, warehouseId } = await createStockContext(
      10,
      'correction-positive',
    );
    const reference = uniqueReference('correction-positive');
    const reason = 'found extra stock';

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/correction')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: 3, reference, reason })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'CORRECTION',
      quantity: 3,
      productId,
      warehouseId,
      reference,
      reason,
    });
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.CORRECTION,
      quantity: 3,
      productId,
      warehouseId,
      reference,
      reason,
    });
    expect(await readStock(productId, warehouseId)).toBe(13);
  });

  it('persists a negative CORRECTION and decreases stock', async () => {
    const { productId, warehouseId } = await createStockContext(
      10,
      'correction-negative',
    );
    const reference = uniqueReference('correction-negative');
    const reason = 'damaged stock';

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/correction')
      .set(authHeader(token))
      .send({ productId, warehouseId, quantity: -2, reference, reason })
      .expect(201);

    const movement = response.body as MovementResponse;

    expect(movement).toMatchObject({
      type: 'CORRECTION',
      quantity: -2,
      productId,
      warehouseId,
      reference,
      reason,
    });
    expect(await findMovement(movement.id)).toMatchObject({
      type: PrismaStockMovementType.CORRECTION,
      quantity: -2,
      productId,
      warehouseId,
      reference,
      reason,
    });
    expect(await readStock(productId, warehouseId)).toBe(8);
  });
});

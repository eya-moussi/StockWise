import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { StockMovementType as PrismaStockMovementType } from '@prisma/client';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

type CountLine = {
  id: number;
  productId: number;
  systemQty: number;
  countedQty: number;
  discrepancy: number;
  justification: string | null;
};

type InventoryCountResponse = {
  id: number;
  warehouseId: number;
  status: string;
  validatedAt: string | null;
  lines: CountLine[];
};

type MessageResponse = {
  message: string;
};

describe('Inventory counts lifecycle (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let adminToken: string;
  let viewerToken: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = (await createE2eApp(moduleRef)) as INestApplication<Server>;
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'inventory-counts', 'ADMIN');

    adminToken = await login(app, 'ADMIN', fixtures);
    viewerToken = await login(app, 'VIEWER', fixtures);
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

  async function createStockContext(
    quantities: readonly number[],
  ): Promise<{ warehouseId: number; productIds: number[] }> {
    const warehouseId = await fixtures.createWarehouse();
    const productIds: number[] = [];

    for (const [index, quantity] of quantities.entries()) {
      const productId = await fixtures.createProduct({
        suffix: `product-${index + 1}`,
      });
      productIds.push(productId);
      await fixtures.createStockLevel(productId, warehouseId, quantity);
    }

    return { warehouseId, productIds };
  }

  async function createCount(
    warehouseId: number,
    lines: Array<{ productId: number; countedQty: number }>,
  ): Promise<InventoryCountResponse> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/inventory-counts')
      .set(authHeader(adminToken))
      .send({ warehouseId, lines })
      .expect(201);

    const count = response.body as InventoryCountResponse;
    fixtures.registerInventoryCount(count.id);
    return count;
  }

  async function getCount(id: number): Promise<InventoryCountResponse> {
    const response = await request(app.getHttpServer())
      .get(`/api/v1/inventory-counts/${id}`)
      .set(authHeader(adminToken))
      .expect(200);

    return response.body as InventoryCountResponse;
  }

  async function patchLine(
    lineId: number,
    body: { countedQty: number; justification?: string },
    status = 200,
  ) {
    return request(app.getHttpServer())
      .patch(`/api/v1/inventory-counts/line/${lineId}`)
      .set(authHeader(adminToken))
      .send(body)
      .expect(status);
  }

  function validateRequest(id: number) {
    return request(app.getHttpServer())
      .patch(`/api/v1/inventory-counts/${id}/validate`)
      .set(authHeader(adminToken));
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

  function correctionsForCount(countId: number) {
    return prisma.stockMovement.findMany({
      where: {
        type: PrismaStockMovementType.CORRECTION,
        externalReference: `Inventaire #${countId}`,
      },
      orderBy: { id: 'asc' },
    });
  }

  it('creates a count with captured system quantities and discrepancies', async () => {
    const { warehouseId, productIds } = await createStockContext([12, 0]);

    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 12 },
      { productId: productIds[1], countedQty: 3 },
    ]);

    expect(count).toMatchObject({
      warehouseId,
      status: 'DRAFT',
      validatedAt: null,
    });
    expect(count.lines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          productId: productIds[0],
          systemQty: 12,
          countedQty: 12,
          discrepancy: 0,
        }),
        expect.objectContaining({
          productId: productIds[1],
          systemQty: 0,
          countedQty: 3,
          discrepancy: 3,
        }),
      ]),
    );

    const persisted = await prisma.inventoryCount.findUnique({
      where: { id: count.id },
      include: { lines: true },
    });
    expect(persisted).not.toBeNull();

    const linesByProduct = new Map(
      persisted!.lines.map((line) => [line.productId, line]),
    );
    expect(linesByProduct.get(productIds[0])).toMatchObject({
      systemQty: 12,
      countedQty: 12,
      discrepancy: 0,
    });
    expect(linesByProduct.get(productIds[1])).toMatchObject({
      systemQty: 0,
      countedQty: 3,
      discrepancy: 3,
    });
  });

  it('updates counted quantities and recalculates the discrepancy', async () => {
    const { warehouseId, productIds } = await createStockContext([10]);
    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 10 },
    ]);
    const line = count.lines[0];

    const updated = await patchLine(line.id, {
      countedQty: 7,
      justification: 'damaged units',
    });
    expect(updated.body).toMatchObject({
      id: line.id,
      countedQty: 7,
      discrepancy: -3,
      justification: 'damaged units',
    });

    const reloaded = await getCount(count.id);
    expect(reloaded.lines[0]).toMatchObject({
      countedQty: 7,
      discrepancy: -3,
      justification: 'damaged units',
    });
    expect(await readStock(productIds[0], warehouseId)).toBe(10);
  });

  it('requires justification for a non-zero discrepancy', async () => {
    const { warehouseId, productIds } = await createStockContext([10]);
    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 10 },
    ]);
    const line = count.lines[0];

    const rejectedUpdate = await patchLine(line.id, { countedQty: 8 }, 400);
    const rejectedBody = rejectedUpdate.body as MessageResponse;
    expect(rejectedBody.message).toBe(
      'Justification is required for discrepancy',
    );

    const unchanged = await getCount(count.id);
    expect(unchanged.status).toBe('DRAFT');
    expect(unchanged.lines[0]).toMatchObject({
      countedQty: 10,
      discrepancy: 0,
    });
    expect(await readStock(productIds[0], warehouseId)).toBe(10);

    await patchLine(line.id, {
      countedQty: 8,
      justification: 'physical count adjustment',
    });

    const validated = await validateRequest(count.id).expect(200);
    const validatedBody = validated.body as InventoryCountResponse;
    expect(validatedBody.status).toBe('VALIDATED');
    expect(await readStock(productIds[0], warehouseId)).toBe(8);
  });

  it('validates inventory and persists signed corrections', async () => {
    const { warehouseId, productIds } = await createStockContext([10, 10, 0]);
    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 14 },
      { productId: productIds[1], countedQty: 6 },
      { productId: productIds[2], countedQty: 2 },
    ]);

    const justifications = [
      'found extra stock',
      'damaged stock',
      'unrecorded receipt',
    ];
    const justificationByProduct = new Map<number, string>(
      productIds.map((productId, index) => [productId, justifications[index]]),
    );

    for (const line of count.lines) {
      await patchLine(line.id, {
        countedQty: line.countedQty,
        justification: justificationByProduct.get(line.productId),
      });
    }

    const validated = await validateRequest(count.id).expect(200);
    const validatedBody = validated.body as InventoryCountResponse;
    expect(validatedBody).toMatchObject({
      id: count.id,
      status: 'VALIDATED',
    });
    expect(validatedBody.validatedAt).not.toBeNull();

    const expectedStock = [14, 6, 2];
    for (const [index, productId] of productIds.entries()) {
      expect(await readStock(productId, warehouseId)).toBe(
        expectedStock[index],
      );
    }

    const corrections = await correctionsForCount(count.id);
    expect(corrections).toHaveLength(3);

    const expectedCorrections = new Map<
      number,
      { quantity: number; direction: 'IN' | 'OUT' }
    >(
      productIds.map((productId, index) => {
        const delta = expectedStock[index] - [10, 10, 0][index];
        return [
          productId,
          {
            quantity: Math.abs(delta),
            direction: delta > 0 ? 'IN' : 'OUT',
          },
        ];
      }),
    );

    const correctionsByProduct = new Map(
      corrections.map((movement) => [movement.productId, movement]),
    );
    for (const productId of productIds) {
      const expected = expectedCorrections.get(productId);
      const movement = correctionsByProduct.get(productId);
      expect(movement).toMatchObject({
        type: PrismaStockMovementType.CORRECTION,
        direction: expected?.direction,
        quantity: expected?.quantity,
        productId,
        warehouseId,
        externalReference: `Inventaire #${count.id}`,
        reason: justificationByProduct.get(productId),
      });
      expect(movement?.reference).toMatch(/^COR-/);
    }
  });

  it('rejects duplicate product IDs when creating a count', async () => {
    const { warehouseId, productIds } = await createStockContext([5]);
    const before = await prisma.inventoryCount.count({
      where: { warehouseId },
    });

    const response = await request(app.getHttpServer())
      .post('/api/v1/inventory-counts')
      .set(authHeader(adminToken))
      .send({
        warehouseId,
        lines: [
          { productId: productIds[0], countedQty: 5 },
          { productId: productIds[0], countedQty: 6 },
        ],
      })
      .expect(400);

    const body = response.body as MessageResponse;
    expect(body.message).toBe(
      'Duplicate product IDs are not allowed in inventory count lines',
    );
    expect(await prisma.inventoryCount.count({ where: { warehouseId } })).toBe(
      before,
    );
  });

  it('allows only one of two concurrent validations', async () => {
    const { warehouseId, productIds } = await createStockContext([5]);
    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 8 },
    ]);

    await patchLine(count.lines[0].id, {
      countedQty: 8,
      justification: 'cycle count adjustment',
    });

    const results = await Promise.all([
      validateRequest(count.id),
      validateRequest(count.id),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([200, 400]);

    const rejected = results.find((result) => result.status === 400);
    const rejectedBody = rejected?.body as MessageResponse | undefined;
    expect(rejectedBody?.message).toBe('Inventory count already validated');

    const persisted = await prisma.inventoryCount.findUniqueOrThrow({
      where: { id: count.id },
    });
    expect(persisted.status).toBe('VALIDATED');
    expect(persisted.validatedAt).not.toBeNull();

    expect(await readStock(productIds[0], warehouseId)).toBe(8);

    const corrections = await correctionsForCount(count.id);
    expect(corrections).toHaveLength(1);
    expect(corrections[0]).toMatchObject({
      direction: 'IN',
      quantity: 3,
      productId: productIds[0],
      warehouseId,
      externalReference: `Inventaire #${count.id}`,
      reason: 'cycle count adjustment',
    });
    expect(corrections[0].reference).toMatch(/^COR-/);

    await validateRequest(count.id).expect(400);
  });

  it('denies VIEWER access to inventory count endpoints', async () => {
    const { warehouseId, productIds } = await createStockContext([5]);
    const count = await createCount(warehouseId, [
      { productId: productIds[0], countedQty: 5 },
    ]);
    const line = count.lines[0];

    const createResponse = await request(app.getHttpServer())
      .post('/api/v1/inventory-counts')
      .set(authHeader(viewerToken))
      .send({
        warehouseId,
        lines: [{ productId: productIds[0], countedQty: 6 }],
      })
      .expect(403);
    const body = createResponse.body as MessageResponse;
    expect(body.message).toBe('Insufficient role');

    await request(app.getHttpServer())
      .get('/api/v1/inventory-counts')
      .set(authHeader(viewerToken))
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/inventory-counts/${count.id}`)
      .set(authHeader(viewerToken))
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/inventory-counts/line/${line.id}`)
      .set(authHeader(viewerToken))
      .send({ countedQty: 6, justification: 'unauthorized update' })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/inventory-counts/${count.id}/validate`)
      .set(authHeader(viewerToken))
      .expect(403);

    const persisted = await prisma.inventoryCount.findUniqueOrThrow({
      where: { id: count.id },
    });
    expect(persisted.status).toBe('DRAFT');
    expect(await readStock(productIds[0], warehouseId)).toBe(5);
  });
});

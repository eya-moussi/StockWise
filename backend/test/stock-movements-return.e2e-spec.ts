import { randomUUID } from 'crypto';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

type MovementResponse = {
  id: number;
  type: string;
  direction: string;
  quantity: number;
  productId: number;
  warehouseId: number;
  reference: string;
  externalReference: string | null;
};

describe('Stock movement return traceability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let token: string;
  let productId: number;
  let warehouseId: number;

  async function resetStock(quantity: number): Promise<void> {
    await prisma.stockLevel.update({
      where: {
        productId_warehouseId: { productId, warehouseId },
      },
      data: { quantity },
    });
  }

  async function readStock(): Promise<number> {
    const level = await prisma.stockLevel.findUnique({
      where: {
        productId_warehouseId: { productId, warehouseId },
      },
    });

    expect(level).not.toBeNull();
    return level?.quantity ?? -1;
  }

  async function getHistory(): Promise<MovementResponse[]> {
    const response = await request(app.getHttpServer())
      .get('/api/v1/stock-movements')
      .query({ productId, warehouseId })
      .set(authHeader(token))
      .expect(200);

    return response.body as MovementResponse[];
  }

  async function countMovements(externalReference: string): Promise<number> {
    return prisma.stockMovement.count({
      where: { externalReference, productId, warehouseId },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleRef);
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'stock-movements-return', 'ADMIN');

    token = await login(app, 'ADMIN', fixtures);
    productId = await fixtures.createProduct({
      suffix: 'return-product',
    });
    warehouseId = await fixtures.createWarehouse({
      suffix: 'return-warehouse',
    });

    await fixtures.createStockLevel(productId, warehouseId, 0);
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

  it('persists RETURN_CLIENT and increases stock', async () => {
    await resetStock(10);
    const externalReference = `return-client-${randomUUID()}`;

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader(token))
      .send({
        type: 'RETURN_CLIENT',
        quantity: 3,
        productId,
        warehouseId,
        externalReference,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      type: 'RETURN_CLIENT',
      direction: 'IN',
      quantity: 3,
      productId,
      warehouseId,
      externalReference,
    });
    expect(response.body.reference.startsWith('RCL-')).toBe(true);
    expect(await readStock()).toBe(13);
    expect(await getHistory()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.id,
          type: 'RETURN_CLIENT',
        }),
      ]),
    );
  });

  it('persists RETURN_SUPPLIER and decreases stock', async () => {
    await resetStock(10);
    const externalReference = `return-supplier-${randomUUID()}`;

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader(token))
      .send({
        type: 'RETURN_SUPPLIER',
        quantity: 3,
        productId,
        warehouseId,
        externalReference,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      type: 'RETURN_SUPPLIER',
      direction: 'OUT',
      quantity: 3,
      productId,
      warehouseId,
      externalReference,
    });
    expect(response.body.reference.startsWith('RFS-')).toBe(true);
    expect(await readStock()).toBe(7);
    expect(await getHistory()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.id,
          type: 'RETURN_SUPPLIER',
        }),
      ]),
    );
  });

  it('rejects an insufficient supplier return without creating a movement', async () => {
    await resetStock(2);
    const externalReference = `return-supplier-insufficient-${randomUUID()}`;

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader(token))
      .send({
        type: 'RETURN_SUPPLIER',
        quantity: 3,
        productId,
        warehouseId,
        externalReference,
      })
      .expect(400);

    expect(await readStock()).toBe(2);
    expect(await countMovements(externalReference)).toBe(0);
  });

  it('prevents concurrent supplier returns from overdrawing stock', async () => {
    await resetStock(5);
    const externalReference = `return-supplier-concurrent-${randomUUID()}`;
    const body = {
      type: 'RETURN_SUPPLIER',
      quantity: 5,
      productId,
      warehouseId,
      externalReference,
    };

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements/return')
        .set(authHeader(token))
        .send(body),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements/return')
        .set(authHeader(token))
        .send(body),
    ]);

    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 400)).toHaveLength(1);
    expect(results.find((result) => result.status === 201)?.body.type).toBe(
      'RETURN_SUPPLIER',
    );
    expect(await readStock()).toBe(0);
    expect(await countMovements(externalReference)).toBe(1);
  });

  it('preserves the existing concurrent OUT stock guard', async () => {
    await resetStock(5);
    const externalReference = `out-concurrent-${randomUUID()}`;
    const body = {
      type: 'OUT',
      quantity: 5,
      productId,
      warehouseId,
      externalReference,
    };

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader(token))
        .send(body),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader(token))
        .send(body),
    ]);

    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 400)).toHaveLength(1);
    expect(results.find((result) => result.status === 201)?.body.type).toBe(
      'OUT',
    );
    expect(await readStock()).toBe(0);
    expect(await countMovements(externalReference)).toBe(1);
  });
});

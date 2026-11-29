import { randomBytes, randomUUID } from 'crypto';

import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { RoleName, WarehouseType } from '@prisma/client';
import * as argon2 from 'argon2';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { createE2eApp } from './create-e2e-app';

jest.setTimeout(20000);

type MovementResponse = {
  id: number;
  type: string;
  quantity: number;
  productId: number;
  warehouseId: number;
  reference: string | null;
};

type LoginResponse = {
  access_token: string;
};

describe('Stock movement return traceability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token: string;
  let productId: number;
  let warehouseId: number;

  const fixtureId = randomUUID();

  const authHeader = () => ({ Authorization: `Bearer ${token}` });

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
      .set(authHeader())
      .expect(200);

    return response.body as MovementResponse[];
  }

  async function countMovements(reference: string): Promise<number> {
    return prisma.stockMovement.count({
      where: { reference, productId, warehouseId },
    });
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleRef);
    prisma = moduleRef.get(PrismaService);

    const password = randomBytes(16).toString('hex');
    const email = `return-e2e-${fixtureId}@test.local`;

    const adminRole = await prisma.role.upsert({
      where: { name: RoleName.ADMIN },
      update: {},
      create: { name: RoleName.ADMIN },
    });

    await prisma.user.create({
      data: {
        fullName: 'Return E2E Admin',
        email,
        passwordHash: await argon2.hash(password),
        roleId: adminRole.id,
      },
    });

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    token = (login.body as LoginResponse).access_token;
    expect(token).toBeDefined();

    const category = await prisma.productCategory.create({
      data: { name: `Return E2E Category ${fixtureId}` },
    });

    const product = await prisma.product.create({
      data: {
        reference: `RETURN-E2E-${fixtureId}`,
        name: `Return E2E Product ${fixtureId}`,
        minStock: 0,
        categoryId: category.id,
      },
    });
    productId = product.id;

    const warehouse = await prisma.warehouse.create({
      data: {
        name: `Return E2E Warehouse ${fixtureId}`,
        type: WarehouseType.PRINCIPAL,
        description: 'Temporary return-traceability E2E fixture',
      },
    });
    warehouseId = warehouse.id;

    await prisma.stockLevel.create({
      data: { productId, warehouseId, quantity: 0 },
    });
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('persists RETURN_CLIENT and increases stock', async () => {
    await resetStock(10);
    const reference = `return-client-${randomUUID()}`;

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader())
      .send({
        type: 'RETURN_CLIENT',
        quantity: 3,
        productId,
        warehouseId,
        reference,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      type: 'RETURN_CLIENT',
      quantity: 3,
      productId,
      warehouseId,
      reference,
    });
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
    const reference = `return-supplier-${randomUUID()}`;

    const response = await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader())
      .send({
        type: 'RETURN_SUPPLIER',
        quantity: 3,
        productId,
        warehouseId,
        reference,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      type: 'RETURN_SUPPLIER',
      quantity: 3,
      productId,
      warehouseId,
      reference,
    });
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
    const reference = `return-supplier-insufficient-${randomUUID()}`;

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements/return')
      .set(authHeader())
      .send({
        type: 'RETURN_SUPPLIER',
        quantity: 3,
        productId,
        warehouseId,
        reference,
      })
      .expect(400);

    expect(await readStock()).toBe(2);
    expect(await countMovements(reference)).toBe(0);
  });

  it('prevents concurrent supplier returns from overdrawing stock', async () => {
    await resetStock(5);
    const reference = `return-supplier-concurrent-${randomUUID()}`;
    const body = {
      type: 'RETURN_SUPPLIER',
      quantity: 5,
      productId,
      warehouseId,
      reference,
    };

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements/return')
        .set(authHeader())
        .send(body),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements/return')
        .set(authHeader())
        .send(body),
    ]);

    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 400)).toHaveLength(1);
    expect(results.find((result) => result.status === 201)?.body.type).toBe(
      'RETURN_SUPPLIER',
    );
    expect(await readStock()).toBe(0);
    expect(await countMovements(reference)).toBe(1);
  });

  it('preserves the existing concurrent OUT stock guard', async () => {
    await resetStock(5);
    const reference = `out-concurrent-${randomUUID()}`;
    const body = {
      type: 'OUT',
      quantity: 5,
      productId,
      warehouseId,
      reference,
    };

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader())
        .send(body),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader())
        .send(body),
    ]);

    expect(results.filter((result) => result.status === 201)).toHaveLength(1);
    expect(results.filter((result) => result.status === 400)).toHaveLength(1);
    expect(results.find((result) => result.status === 201)?.body.type).toBe(
      'OUT',
    );
    expect(await readStock()).toBe(0);
    expect(await countMovements(reference)).toBe(1);
  });
});

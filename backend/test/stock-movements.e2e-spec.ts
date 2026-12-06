import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

describe('Stock Movements concurrency', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let token: string;
  let productId: number;
  let warehouseId: number;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleRef);
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'stock-movements', 'ADMIN');

    token = await login(app, 'ADMIN', fixtures);
    productId = await fixtures.createProduct();
    warehouseId = await fixtures.createWarehouse();

    await fixtures.createStockLevel(productId, warehouseId, 100);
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

  it('should prevent negative stock with concurrent OUT', async () => {
    const movement = {
      type: 'OUT',
      quantity: 80,
      productId,
      warehouseId,
      externalReference: `${fixtures.suffix}-concurrent-out`,
    };

    const results = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader(token))
        .send(movement),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set(authHeader(token))
        .send(movement),
    ]);

    const success = results.filter((result) => result.status === 201);
    const failed = results.filter((result) => result.status === 400);

    expect(success).toHaveLength(1);
    expect(failed).toHaveLength(1);
  });
});

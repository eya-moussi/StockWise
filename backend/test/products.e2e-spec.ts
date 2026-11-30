import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

describe('Products API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let token: string;
  let categoryId: number;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleFixture);
    prisma = moduleFixture.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'products', 'ADMIN');

    token = await login(app, 'ADMIN', fixtures);
    categoryId = await fixtures.createCategory('products');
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

  it('GET /products should return products', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/products')
      .set(authHeader(token))
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({
        data: expect.any(Array),
        total: expect.any(Number),
        page: expect.any(Number),
        limit: expect.any(Number),
        totalPages: expect.any(Number),
      }),
    );
  });

  it('POST /products should create product', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(authHeader(token))
      .send({
        reference: `${fixtures.suffix}-created`,
        name: 'Test Product',
        minStock: 10,
        categoryId,
      })
      .expect(201);

    expect(response.body).toMatchObject({
      name: 'Test Product',
      minStock: 10,
      categoryId,
    });
    expect(Number.isSafeInteger(response.body.id)).toBe(true);

    fixtures.registerProduct(response.body.id);
  });
});

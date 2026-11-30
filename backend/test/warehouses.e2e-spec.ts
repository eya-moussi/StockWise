import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

describe('Warehouses API (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;
  let token: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleFixture);
    prisma = moduleFixture.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'warehouses', 'ADMIN');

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

  it('GET /warehouses should return warehouses', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/warehouses')
      .set(authHeader(token))
      .expect(200);

    expect(Array.isArray(response.body)).toBe(true);
  });

  it('POST /warehouses should create warehouse', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/warehouses')
      .set(authHeader(token))
      .send({
        name: `Test Warehouse ${fixtures.suffix}`,
        type: 'PRINCIPAL',
        description: 'Created from e2e test',
      })
      .expect(201);

    expect(response.body.type).toBe('PRINCIPAL');
    expect(Number.isSafeInteger(response.body.id)).toBe(true);

    fixtures.registerWarehouse(response.body.id);
  });
});

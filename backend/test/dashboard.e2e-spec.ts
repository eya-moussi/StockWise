import type { Server } from 'http';
import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { authHeader, login } from './e2e-auth';
import type { E2eRole } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

type DashboardMovementCounts = {
  IN: number;
  OUT: number;
  TRANSFER: number;
  RETURN_CLIENT: number;
  RETURN_SUPPLIER: number;
  CORRECTION: number;
};

type DashboardResponse = {
  totals: {
    products: number;
    categories: number;
    warehouses: number;
    movements: number;
    stockQuantity: number;
  };
  lowStockCount: number;
  movementsByType: DashboardMovementCounts;
  recentMovements: unknown[];
};

const anyNumber: unknown = expect.any(Number);
const anyArray: unknown = expect.any(Array);

describe('Dashboard (e2e)', () => {
  let app: INestApplication<Server>;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;

  const roles: E2eRole[] = ['ADMIN', 'STOCK_MANAGER', 'VIEWER'];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = (await createE2eApp(moduleFixture)) as INestApplication<Server>;
    prisma = moduleFixture.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'dashboard', 'ADMIN');

    const categoryId = await fixtures.createCategory('dashboard');
    const productId = await fixtures.createProduct({
      categoryId,
      minStock: 5,
      suffix: 'dashboard',
    });
    const warehouseId = await fixtures.createWarehouse({ suffix: 'dashboard' });
    await fixtures.createStockLevel(productId, warehouseId, 3);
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

  it.each(roles)('allows %s to read the dashboard snapshot', async (role) => {
    const token = await login(app, role, fixtures);

    const response = await request(app.getHttpServer())
      .get('/api/v1/dashboard')
      .set(authHeader(token))
      .expect(200);

    const body = response.body as DashboardResponse;

    expect(body).toMatchObject({
      totals: {
        products: anyNumber,
        categories: anyNumber,
        warehouses: anyNumber,
        movements: anyNumber,
        stockQuantity: anyNumber,
      },
      lowStockCount: anyNumber,
      movementsByType: {
        IN: anyNumber,
        OUT: anyNumber,
        TRANSFER: anyNumber,
        RETURN_CLIENT: anyNumber,
        RETURN_SUPPLIER: anyNumber,
        CORRECTION: anyNumber,
      },
      recentMovements: anyArray,
    });

    expect(body).not.toHaveProperty('alerts');
    expect(body).not.toHaveProperty('recentAlerts');
    expect(body.totals.products).toBeGreaterThanOrEqual(1);
    expect(body.totals.categories).toBeGreaterThanOrEqual(1);
    expect(body.totals.warehouses).toBeGreaterThanOrEqual(1);
    expect(body.totals.stockQuantity).toBeGreaterThanOrEqual(3);
    expect(body.lowStockCount).toBeGreaterThanOrEqual(1);
  });
});

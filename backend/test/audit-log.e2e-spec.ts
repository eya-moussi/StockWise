import { INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  authHeader,
  E2E_USERS,
  getE2eUser,
  login,
} from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

jest.setTimeout(20000);

describe('Audit log reliability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;

  let adminUserId = 0;
  let token = '';
  let categoryId = 0;

  const buildCreateProductBody = (suffix: string) => ({
    reference: `REF-${suffix}-${fixtures.suffix.slice(-20)}`,
    name: `Audit E2E Product ${fixtures.suffix} ${suffix}`,
    minStock: 0,
    categoryId,
  });

  const postProduct = async (suffix: string) => {
    const body = buildCreateProductBody(suffix);

    const response = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(authHeader(token))
      .send(body)
      .expect(201);

    const productId = response.body.id;
    expect(Number.isSafeInteger(productId)).toBe(true);
    expect(productId).toBeGreaterThan(0);

    fixtures.registerProduct(productId);

    return { body, response, productId: productId as number };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleRef);
    prisma = moduleRef.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'audit-log', 'ADMIN');

    token = await login(app, 'ADMIN', fixtures);
    adminUserId = (await getE2eUser(prisma, 'ADMIN')).id;
    categoryId = await fixtures.createCategory('audit-log');
  });

  afterEach(() => {
    jest.restoreAllMocks();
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

  it('persists the audit row before the successful HTTP response completes', async () => {
    const requestStartedAt = new Date();

    const { body, response, productId } = await postProduct('success');

    expect(response.body).toMatchObject({
      id: productId,
      reference: body.reference,
      name: body.name,
      minStock: 0,
      categoryId,
    });

    const auditRow = await prisma.auditLog.findFirst({
      where: {
        action: 'POST',
        entity: '/api/v1/products',
        entityId: productId,
        userId: adminUserId,
        userEmail: E2E_USERS.ADMIN.email,
        createdAt: { gte: requestStartedAt },
      },
      orderBy: { createdAt: 'desc' },
    });

    expect(auditRow).not.toBeNull();
    expect(auditRow).toMatchObject({
      action: 'POST',
      entity: '/api/v1/products',
      entityId: productId,
      userId: adminUserId,
      userEmail: E2E_USERS.ADMIN.email,
    });
  });

  it('keeps the business response successful when audit persistence fails', async () => {
    const requestStartedAt = new Date();

    const createSpy = jest
      .spyOn(prisma.auditLog, 'create')
      .mockRejectedValueOnce(
        new Error('simulated audit persistence failure'),
      );

    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const unhandledRejectionSpy = jest.fn();
    process.on('unhandledRejection', unhandledRejectionSpy);

    try {
      const { body, productId } = await postProduct('audit-failure');

      await new Promise<void>((resolve) => setImmediate(resolve));

      const persistedProduct = await prisma.product.findUnique({
        where: { id: productId },
      });

      expect(persistedProduct).not.toBeNull();
      expect(persistedProduct).toMatchObject({
        id: productId,
        reference: body.reference,
        name: body.name,
      });

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
      expect(loggerErrorSpy).toHaveBeenCalledWith(
        'Audit log persistence failed',
      );
      expect(unhandledRejectionSpy).not.toHaveBeenCalled();

      const auditRow = await prisma.auditLog.findFirst({
        where: {
          action: 'POST',
          entity: '/api/v1/products',
          entityId: productId,
          userId: adminUserId,
          createdAt: { gte: requestStartedAt },
        },
      });

      expect(auditRow).toBeNull();
    } finally {
      process.off('unhandledRejection', unhandledRejectionSpy);
    }
  });
});

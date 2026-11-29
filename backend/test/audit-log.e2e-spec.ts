import { INestApplication, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { RoleName } from '@prisma/client';
import { randomBytes, randomUUID } from 'crypto';
import * as argon2 from 'argon2';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { createE2eApp } from './create-e2e-app';

jest.setTimeout(20000);

describe('Audit log reliability (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const fixtureId = randomUUID();
  const email = `audit-e2e-${fixtureId}@test.local`;

  let adminUserId = 0;
  let token = '';
  let categoryId = 0;

  const authHeader = () => ({ Authorization: `Bearer ${token}` });

  const buildCreateProductBody = (suffix: string) => ({
    reference: `AUDIT-E2E-${fixtureId}-${suffix}`,
    name: `Audit E2E Product ${fixtureId} ${suffix}`,
    minStock: 0,
    categoryId,
  });

  const postProduct = async (suffix: string) => {
    const body = buildCreateProductBody(suffix);

    const response = await request(app.getHttpServer())
      .post('/api/v1/products')
      .set(authHeader())
      .send(body)
      .expect(201);

    const productId = response.body.id;
    expect(Number.isSafeInteger(productId)).toBe(true);
    expect(productId).toBeGreaterThan(0);

    return { body, response, productId: productId as number };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleRef);
    prisma = moduleRef.get(PrismaService);

    const jwtService = moduleRef.get(JwtService);
    const password = randomBytes(16).toString('hex');

    const adminRole = await prisma.role.upsert({
      where: { name: RoleName.ADMIN },
      update: {},
      create: { name: RoleName.ADMIN },
    });

    const user = await prisma.user.create({
      data: {
        fullName: `Audit E2E Admin ${fixtureId}`,
        email,
        passwordHash: await argon2.hash(password),
        roleId: adminRole.id,
      },
    });

    adminUserId = user.id;
    token = jwtService.sign({
      sub: String(user.id),
      email,
      role: RoleName.ADMIN,
    });

    const category = await prisma.productCategory.create({
      data: { name: `Audit E2E Category ${fixtureId}` },
    });

    categoryId = category.id;
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    try {
      if (prisma) {
        if (categoryId > 0) {
          await prisma.product.deleteMany({
            where: { categoryId },
          });
        }

        if (adminUserId > 0) {
          await prisma.auditLog.deleteMany({
            where: { userId: adminUserId },
          });
        }

        if (categoryId > 0) {
          await prisma.productCategory.delete({
            where: { id: categoryId },
          });
        }

        if (adminUserId > 0) {
          await prisma.user.delete({
            where: { id: adminUserId },
          });
        }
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
        userEmail: email,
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
      userEmail: email,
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

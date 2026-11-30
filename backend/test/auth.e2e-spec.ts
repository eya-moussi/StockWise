import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';
import { E2E_USERS, E2eRole, login } from './e2e-auth';
import { createE2eApp } from './create-e2e-app';
import { createE2eFixtures, E2eFixtures } from './e2e-fixtures';

describe('Auth E2E', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fixtures: E2eFixtures;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = await createE2eApp(moduleFixture);
    prisma = moduleFixture.get(PrismaService);
    fixtures = createE2eFixtures(prisma, 'auth', 'ADMIN');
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

  it('should login with valid credentials', async () => {
    const token = await login(app, 'ADMIN', fixtures);

    expect(token).toBeDefined();
  });

  it('should login with each supported role', async () => {
    const roles: E2eRole[] = ['ADMIN', 'STOCK_MANAGER', 'VIEWER'];

    for (const role of roles) {
      const token = await login(app, role, fixtures);
      expect(token).toBeDefined();
      expect(E2E_USERS[role].email).toContain('@stockwise.test');
    }
  });

  it('should fail with invalid credentials', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: E2E_USERS.ADMIN.email,
        password: 'WrongPassword123!',
      })
      .expect(401);
  });
});

import { INestApplication } from '@nestjs/common';
import { TestingModule } from '@nestjs/testing';
import { configureApplication } from '../src/configure-application';
import { PrismaService } from '../src/prisma/prisma.service';
import { E2eLoginAuditMarkerInterceptor } from './e2e-login-audit-marker.interceptor';

export async function createE2eApp(
  moduleRef: TestingModule,
): Promise<INestApplication> {
  const app = moduleRef.createNestApplication();

  // Register first: Nest executes global interceptors in registration order,
  // so this marker is attached before AuditInterceptor writes the audit row.
  app.useGlobalInterceptors(new E2eLoginAuditMarkerInterceptor());

  configureApplication(app, moduleRef.get(PrismaService));
  await app.init();
  return app;
}
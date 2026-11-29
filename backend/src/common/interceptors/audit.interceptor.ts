import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';

import { concatMap, Observable } from 'rxjs';

import { PrismaService } from '../../prisma/prisma.service';

const AUDIT_FAILURE_MESSAGE = 'Audit log persistence failed';
const NON_AUDITED_METHODS = ['GET', 'HEAD', 'OPTIONS'];

type UnknownRecord = Record<string, unknown>;

const isRecord = (value: unknown): value is UnknownRecord =>
  typeof value === 'object' && value !== null;

const isPositiveSafeInteger = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0;

const toPositiveSafeInteger = (value: unknown): number | null => {
  if (isPositiveSafeInteger(value)) {
    return value;
  }

  if (typeof value === 'string' && /^\d+$/.test(value)) {
    const parsed = Number(value);

    if (isPositiveSafeInteger(parsed)) {
      return parsed;
    }
  }

  return null;
};

const resolveEntityId = (result: unknown, request: any): number | null => {
  const resultId = isRecord(result) ? result.id : undefined;
  const fromResult = toPositiveSafeInteger(resultId);

  if (fromResult !== null) {
    return fromResult;
  }

  return toPositiveSafeInteger(request?.params?.id);
};

@Injectable()
export class AuditInterceptor implements NestInterceptor {

  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private prisma: PrismaService,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<any> {

    const request = context.switchToHttp().getRequest();

    return next.handle().pipe(
      concatMap(async (result) => {
        if (NON_AUDITED_METHODS.includes(request.method)) {
          return result;
        }

        try {
          await this.writeAudit(request, result);
        } catch {
          this.logger.error(AUDIT_FAILURE_MESSAGE);
        }

        return result;
      }),
    );
  }

  private async writeAudit(request: any, result: unknown): Promise<void> {
    const user = isRecord(request?.user) ? request.user : undefined;
    const email = user?.email;

    await this.prisma.auditLog.create({
      data: {
        action: request.method,
        entity: request.route.path,
        entityId: resolveEntityId(result, request),
        userId: toPositiveSafeInteger(user?.userId),
        userEmail: typeof email === 'string' ? email : null,
      },
    });
  }

}

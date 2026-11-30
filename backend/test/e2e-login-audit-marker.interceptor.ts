import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable } from 'rxjs';

export const E2E_LOGIN_MARKER_HEADER = 'x-e2e-login-marker';

@Injectable()
export class E2eLoginAuditMarkerInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest();
    const marker = request?.headers?.[E2E_LOGIN_MARKER_HEADER];

    if (
      request?.method === 'POST' &&
      request?.route?.path === '/api/v1/auth/login' &&
      typeof marker === 'string' &&
      marker.length > 0
    ) {
      request.user = { ...(request.user ?? {}), email: marker };
    }

    return next.handle();
  }
}

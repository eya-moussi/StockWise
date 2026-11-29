import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import type { RoleName } from '@prisma/client';

import { ROLES_KEY } from '../decorators/roles.decorators';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleName[]>(
      ROLES_KEY,
      [
        context.getHandler(),
        context.getClass(),
      ],
    );

    if (!Array.isArray(requiredRoles) || requiredRoles.length === 0) {
      throw new ForbiddenException('Required roles are not configured');
    }

    const request = context.switchToHttp().getRequest<{ user?: unknown }>();
    const user = request.user;

    if (user === null || typeof user !== 'object' || Array.isArray(user)) {
      throw new UnauthorizedException('User is not authenticated');
    }

    const role = (user as { role?: unknown }).role;

    if (typeof role !== 'string' || !requiredRoles.includes(role as RoleName)) {
      throw new ForbiddenException('Insufficient role');
    }

    return true;
  }
}

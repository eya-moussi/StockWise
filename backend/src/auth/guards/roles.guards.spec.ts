import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';

import { Reflector } from '@nestjs/core';

import type { RoleName } from '@prisma/client';

import { ROLES_KEY } from '../decorators/roles.decorators';

import { RolesGuard } from './roles.guards';

describe('RolesGuard', () => {
  const handler = jest.fn();
  const controller = class TestController {};

  const createReflector = (metadata: Map<unknown, RoleName[]>) => {
    const getAllAndOverride = jest.fn(
      (_key: string, targets: unknown[]): RoleName[] | undefined => {
        for (const target of targets) {
          if (metadata.has(target)) {
            return metadata.get(target);
          }
        }

        return undefined;
      },
    );

    return {
      getAllAndOverride,
      reflector: { getAllAndOverride } as unknown as Reflector,
    };
  };

  const createContext = (user: unknown): ExecutionContext =>
    ({
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  const createGuard = (metadata: Map<unknown, RoleName[]>) => {
    const { reflector, getAllAndOverride } = createReflector(metadata);

    return {
      guard: new RolesGuard(reflector),
      getAllAndOverride,
    };
  };

  it.each<[RoleName, RoleName[]]>([
    ['ADMIN', ['ADMIN']],
    ['STOCK_MANAGER', ['STOCK_MANAGER']],
    ['VIEWER', ['VIEWER']],
  ])('allows %s when explicitly listed', (role, requiredRoles) => {
    const { guard } = createGuard(new Map([[handler, requiredRoles]]));

    expect(guard.canActivate(createContext({ role }))).toBe(true);
  });

  it('rejects a role that is not listed', () => {
    const { guard } = createGuard(new Map([[handler, ['ADMIN']]]));

    expect(() =>
      guard.canActivate(createContext({ role: 'VIEWER' })),
    ).toThrow(ForbiddenException);
  });

  it.each([undefined, null])(
    'rejects missing metadata value %p',
    (metadataValue) => {
      const metadata = new Map<unknown, RoleName[]>();

      if (metadataValue !== undefined) {
        metadata.set(handler, metadataValue);
      }

      const { guard } = createGuard(metadata);

      expect(() =>
        guard.canActivate(createContext({ role: 'ADMIN' })),
      ).toThrow(ForbiddenException);
    },
  );

  it('rejects empty role metadata', () => {
    const { guard } = createGuard(new Map([[handler, []]]));

    expect(() =>
      guard.canActivate(createContext({ role: 'ADMIN' })),
    ).toThrow(ForbiddenException);
  });

  it.each<[string, unknown]>([
    ['missing', undefined],
    ['null', null],
    ['string', 'ADMIN'],
    ['number', 7],
    ['boolean', true],
  ])('rejects %s user with UnauthorizedException', (_label, user) => {
    const { guard } = createGuard(new Map([[handler, ['ADMIN']]]));

    expect(() => guard.canActivate(createContext(user))).toThrow(
      UnauthorizedException,
    );
  });

  it('rejects an array user with a role property with UnauthorizedException', () => {
    const user = Object.assign([], { role: 'ADMIN' });
    const { guard } = createGuard(new Map([[handler, ['ADMIN']]]));

    expect(() => guard.canActivate(createContext(user))).toThrow(
      UnauthorizedException,
    );
  });

  it.each<[string, unknown]>([
    ['missing', {}],
    ['undefined', { role: undefined }],
    ['null', { role: null }],
    ['invalid', { role: 'UNKNOWN' }],
    ['lowercase', { role: 'admin' }],
    ['non-string', { role: 1 }],
  ])('rejects %s role with ForbiddenException', (_label, user) => {
    const { guard } = createGuard(
      new Map([[handler, ['ADMIN', 'STOCK_MANAGER', 'VIEWER']]]),
    );

    expect(() => guard.canActivate(createContext(user))).toThrow(
      ForbiddenException,
    );
  });

  it('uses class-level metadata when method-level metadata is absent', () => {
    const { guard, getAllAndOverride } = createGuard(
      new Map([[controller, ['VIEWER']]]),
    );

    expect(guard.canActivate(createContext({ role: 'VIEWER' }))).toBe(true);
    expect(getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      handler,
      controller,
    ]);
  });

  it('lets method-level metadata override class-level metadata', () => {
    const { guard } = createGuard(
      new Map([
        [handler, ['VIEWER']],
        [controller, ['ADMIN']],
      ]),
    );

    expect(guard.canActivate(createContext({ role: 'VIEWER' }))).toBe(true);
    expect(() =>
      guard.canActivate(createContext({ role: 'ADMIN' })),
    ).toThrow(ForbiddenException);
  });

  it('looks up metadata with the handler before the class', () => {
    const { guard, getAllAndOverride } = createGuard(
      new Map([
        [handler, ['STOCK_MANAGER']],
        [controller, ['VIEWER']],
      ]),
    );

    expect(
      guard.canActivate(createContext({ role: 'STOCK_MANAGER' })),
    ).toBe(true);
    expect(getAllAndOverride).toHaveBeenCalledWith(ROLES_KEY, [
      handler,
      controller,
    ]);
  });
});

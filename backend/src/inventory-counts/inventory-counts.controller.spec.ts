import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RoleName } from '@prisma/client';
import { Test, TestingModule } from '@nestjs/testing';

import { RolesGuard } from '../auth/guards/roles.guards';
import { InventoryCountsController } from './inventory-counts.controller';
import { InventoryCountsService } from './inventory-counts.service';

describe('InventoryCountsController', () => {
  let controller: InventoryCountsController;
  let service: { validate: jest.Mock };

  beforeEach(async () => {
    service = { validate: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [InventoryCountsController],
      providers: [
        {
          provide: InventoryCountsService,
          useValue: service,
        },
      ],
    }).compile();

    controller = module.get<InventoryCountsController>(
      InventoryCountsController,
    );
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it('passes the authenticated user ID to inventory-count validation', () => {
    controller.validate('5', { user: { userId: '23' } });

    expect(service.validate).toHaveBeenCalledWith(5, 23);
  });

  describe('read permissions', () => {
    const guard = new RolesGuard(new Reflector());

    const canActivate = (
      handler: (id: string) => unknown,
      role: RoleName,
    ) =>
      guard.canActivate({
        getHandler: () => handler,
        getClass: () => InventoryCountsController,
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      } as unknown as ExecutionContext);

    const readEndpoints: Array<[string, (id: string) => unknown]> = [
      ['list inventory counts', InventoryCountsController.prototype.findAll],
      ['read one inventory count', InventoryCountsController.prototype.findOne],
    ];

    it.each(readEndpoints)(
      'allows ADMIN and STOCK_MANAGER to %s',
      (_label, handler) => {
        expect(canActivate(handler, 'ADMIN')).toBe(true);
        expect(canActivate(handler, 'STOCK_MANAGER')).toBe(true);
      },
    );

    it.each(readEndpoints)('denies VIEWER access to %s', (_label, handler) => {
      expect(() => canActivate(handler, 'VIEWER')).toThrow(ForbiddenException);
    });
  });
});

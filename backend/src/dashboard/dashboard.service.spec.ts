import { StockMovementType } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { StockLevelsService } from '../stock-levels/stock-levels.service';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import { DashboardService } from './dashboard.service';

describe('DashboardService', () => {
  let service: DashboardService;
  let prisma: {
    product: { count: jest.Mock };
    productCategory: { count: jest.Mock };
    warehouse: { count: jest.Mock };
    stockLevel: { aggregate: jest.Mock };
    stockMovement: { groupBy: jest.Mock };
  };
  let stockLevels: { findLowStock: jest.Mock };
  let stockMovements: { findDashboardMovements: jest.Mock };

  const createdAt = new Date('2026-01-02T00:00:00.000Z');

  beforeEach(() => {
    prisma = {
      product: { count: jest.fn().mockResolvedValue(0) },
      productCategory: { count: jest.fn().mockResolvedValue(0) },
      warehouse: { count: jest.fn().mockResolvedValue(0) },
      stockLevel: {
        aggregate: jest.fn().mockResolvedValue({ _sum: { quantity: null } }),
      },
      stockMovement: { groupBy: jest.fn().mockResolvedValue([]) },
    };
    stockLevels = {
      findLowStock: jest.fn().mockResolvedValue([]),
    };
    stockMovements = {
      findDashboardMovements: jest
        .fn()
        .mockResolvedValue({ data: [], total: 0 }),
    };

    service = new DashboardService(
      prisma as unknown as PrismaService,
      stockLevels as unknown as StockLevelsService,
      stockMovements as unknown as StockMovementsService,
    );
  });

  it('returns the F12 dashboard snapshot from all records', async () => {
    prisma.product.count.mockResolvedValue(7);
    prisma.productCategory.count.mockResolvedValue(3);
    prisma.warehouse.count.mockResolvedValue(2);
    prisma.stockLevel.aggregate.mockResolvedValue({ _sum: { quantity: 42 } });
    stockLevels.findLowStock.mockResolvedValue([
      { id: 1 },
      { id: 2 },
      { id: 3 },
    ]);
    stockMovements.findDashboardMovements.mockResolvedValue({
      data: [
        {
          id: 10,
          type: StockMovementType.IN,
          quantity: 4,
          createdAt,
          product: { id: 1, name: 'Product 1' },
          warehouse: { id: 2, name: 'Warehouse 2' },
        },
      ],
      total: 11,
    });
    prisma.stockMovement.groupBy.mockResolvedValue([
      { type: StockMovementType.IN, _count: { _all: 6 } },
      { type: StockMovementType.CORRECTION, _count: { _all: 2 } },
    ]);

    await expect(service.getDashboard()).resolves.toEqual({
      totals: {
        products: 7,
        categories: 3,
        warehouses: 2,
        movements: 11,
        stockQuantity: 42,
      },
      lowStockCount: 3,
      movementsByType: {
        IN: 6,
        OUT: 0,
        TRANSFER: 0,
        RETURN_CLIENT: 0,
        RETURN_SUPPLIER: 0,
        CORRECTION: 2,
      },
      recentMovements: [
        {
          id: 10,
          type: StockMovementType.IN,
          quantity: 4,
          createdAt,
          product: { id: 1, name: 'Product 1' },
          warehouse: { id: 2, name: 'Warehouse 2' },
        },
      ],
    });
  });

  it('queries unfiltered all-time sources and reuses existing services', async () => {
    await service.getDashboard();

    expect(prisma.product.count).toHaveBeenCalledWith();
    expect(prisma.productCategory.count).toHaveBeenCalledWith();
    expect(prisma.warehouse.count).toHaveBeenCalledWith();
    expect(prisma.stockLevel.aggregate).toHaveBeenCalledWith({
      _sum: { quantity: true },
    });
    expect(prisma.stockMovement.groupBy).toHaveBeenCalledWith({
      by: ['type'],
      _count: { _all: true },
    });
    expect(stockLevels.findLowStock).toHaveBeenCalledWith();
    expect(stockMovements.findDashboardMovements).toHaveBeenCalledWith();
  });

  it('returns zero-safe values for an empty database', async () => {
    await expect(service.getDashboard()).resolves.toEqual({
      totals: {
        products: 0,
        categories: 0,
        warehouses: 0,
        movements: 0,
        stockQuantity: 0,
      },
      lowStockCount: 0,
      movementsByType: {
        IN: 0,
        OUT: 0,
        TRANSFER: 0,
        RETURN_CLIENT: 0,
        RETURN_SUPPLIER: 0,
        CORRECTION: 0,
      },
      recentMovements: [],
    });
  });
});

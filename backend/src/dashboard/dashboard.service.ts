import { Injectable } from '@nestjs/common';
import { StockMovementType } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { StockLevelsService } from '../stock-levels/stock-levels.service';
import { StockMovementsService } from '../stock-movements/stock-movements.service';
import {
  DashboardMovementCountsDto,
  DashboardRecentMovementDto,
  DashboardResponseDto,
} from './dto/dashboard-response.dto';

type MovementTypeCount = {
  type: StockMovementType;
  _count: { _all: number };
};

type RecentMovementSource = {
  id: number;
  type: StockMovementType;
  quantity: number;
  createdAt: Date;
  product: {
    id: number;
    name: string;
  };
  warehouse: {
    id: number;
    name: string;
  };
};

@Injectable()
export class DashboardService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLevelsService: StockLevelsService,
    private readonly stockMovementsService: StockMovementsService,
  ) {}

  async getDashboard(): Promise<DashboardResponseDto> {
    const [
      products,
      categories,
      warehouses,
      stock,
      lowStock,
      movements,
      movementGroups,
    ] = await Promise.all([
      this.prisma.product.count(),
      this.prisma.productCategory.count(),
      this.prisma.warehouse.count(),
      this.prisma.stockLevel.aggregate({
        _sum: {
          quantity: true,
        },
      }),
      this.stockLevelsService.findLowStock(),
      this.stockMovementsService.findDashboardMovements(),
      this.prisma.stockMovement.groupBy({
        by: ['type'],
        _count: {
          _all: true,
        },
      }),
    ]);

    return {
      totals: {
        products,
        categories,
        warehouses,
        movements: movements.total,
        stockQuantity: stock._sum.quantity ?? 0,
      },
      lowStockCount: lowStock.length,
      movementsByType: this.toMovementCounts(movementGroups),
      recentMovements: this.toRecentMovements(movements.data),
    };
  }

  private toMovementCounts(
    groups: readonly MovementTypeCount[],
  ): DashboardMovementCountsDto {
    const counts: DashboardMovementCountsDto = {
      IN: 0,
      OUT: 0,
      TRANSFER: 0,
      RETURN_CLIENT: 0,
      RETURN_SUPPLIER: 0,
      CORRECTION: 0,
    };

    for (const group of groups) {
      counts[group.type] = group._count._all;
    }

    return counts;
  }

  private toRecentMovements(
    movements: readonly RecentMovementSource[],
  ): DashboardRecentMovementDto[] {
    return movements.map((movement) => ({
      id: movement.id,
      type: movement.type,
      quantity: movement.quantity,
      createdAt: movement.createdAt,
      product: {
        id: movement.product.id,
        name: movement.product.name,
      },
      warehouse: {
        id: movement.warehouse.id,
        name: movement.warehouse.name,
      },
    }));
  }
}

import { Injectable } from '@nestjs/common';
import { Product, StockLevel, Warehouse } from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';

type StockLevelWithWarehouse = StockLevel & { warehouse: Warehouse };

type ProductWithStockLevels = Product & {
  stockLevels: StockLevelWithWarehouse[];
};

type LowStockRow = {
  id: number | null;
  productId: number;
  warehouseId: number;
  quantity: number;
  product: Product;
  warehouse: Warehouse;
};

function pairKey(productId: number, warehouseId: number): string {
  return `${productId}:${warehouseId}`;
}

@Injectable()
export class StockLevelsService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async findLevel(
    productId: number,
    warehouseId: number,
  ) {
    return this.prisma.stockLevel.findUnique({
      where: {
        productId_warehouseId: {
          productId,
          warehouseId,
        },
      },
    });
  }

  async upsertLevel(
    productId: number,
    warehouseId: number,
    quantity: number,
  ) {
    return this.prisma.stockLevel.upsert({
      where: {
        productId_warehouseId: {
          productId,
          warehouseId,
        },
      },

      update: {
        quantity,
      },

      create: {
        productId,
        warehouseId,
        quantity,
      },
    });
  }
  async findAll() {
  return this.prisma.stockLevel.findMany({
    include: {
      product: true,
      warehouse: true,
    },
    orderBy: {
      quantity: 'desc',
    },
  });
}
  async findLowStock(): Promise<LowStockRow[]> {
    const products: ProductWithStockLevels[] =
      await this.prisma.product.findMany({
        where: {
          minStock: {
            gt: 0,
          },
        },
        include: {
          stockLevels: {
            include: {
              warehouse: true,
            },
          },
        },
        orderBy: {
          id: 'asc',
        },
      });

    const warehouses: Warehouse[] = await this.prisma.warehouse.findMany({
      orderBy: {
        id: 'asc',
      },
    });

    const levelsByPair = new Map<string, StockLevelWithWarehouse>();
    for (const product of products) {
      for (const level of product.stockLevels) {
        levelsByPair.set(pairKey(product.id, level.warehouseId), level);
      }
    }

    const lowStock: LowStockRow[] = [];
    const sortedProducts = [...products].sort((a, b) => a.id - b.id);
    const sortedWarehouses = [...warehouses].sort((a, b) => a.id - b.id);

    for (const productWithLevels of sortedProducts) {
      if (productWithLevels.minStock <= 0) {
        continue;
      }

      const { stockLevels, ...product } = productWithLevels;

      for (const warehouse of sortedWarehouses) {
        const level = levelsByPair.get(pairKey(product.id, warehouse.id));
        const quantity = level ? level.quantity : 0;

        if (quantity > product.minStock) {
          continue;
        }

        lowStock.push({
          id: level ? level.id : null,
          productId: product.id,
          warehouseId: warehouse.id,
          quantity,
          product,
          warehouse,
        });
      }
    }

    return lowStock;
  }
}
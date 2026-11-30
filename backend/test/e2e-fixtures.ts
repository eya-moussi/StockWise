import { randomUUID } from 'crypto';
import { Prisma, PrismaClient, WarehouseType } from '@prisma/client';

import { E2E_USERS, E2eRole } from './e2e-env';

type CreateProductOptions = {
  categoryId?: number;
  minStock?: number;
  name?: string;
  suffix?: string;
};

type CreateWarehouseOptions = {
  description?: string;
  name?: string;
  suffix?: string;
  type?: WarehouseType;
};

export class E2eFixtures {
  readonly suffix: string;

  private readonly userEmail: string;
  private readonly categoryIds: number[] = [];
  private readonly productIds: number[] = [];
  private readonly warehouseIds: number[] = [];
  private readonly inventoryCountIds: number[] = [];
  private readonly auditLogIds: number[] = [];

  constructor(
    private readonly prisma: PrismaClient,
    options: {
      label: string;
      role: E2eRole;
    },
  ) {
    this.suffix = `${options.label}-${randomUUID()}`;
    this.userEmail = E2E_USERS[options.role].email;
  }

  async createCategory(suffix = 'category'): Promise<number> {
    const category = await this.prisma.productCategory.create({
      data: { name: `${this.suffix}-${suffix}-${randomUUID()}` },
    });

    this.categoryIds.push(category.id);
    return category.id;
  }

  async createProduct(options: CreateProductOptions = {}): Promise<number> {
    const categoryId = options.categoryId ?? (await this.createCategory());

    const product = await this.prisma.product.create({
      data: {
        reference: `E2E-${this.suffix}-${options.suffix ?? 'product'}-${randomUUID()}`,
        name: options.name ?? `E2E product ${this.suffix}`,
        minStock: options.minStock ?? 0,
        categoryId,
      },
    });

    this.registerProduct(product.id);
    return product.id;
  }

  registerProduct(productId: number): void {
    this.registerId(this.productIds, productId);
  }

  async createWarehouse(options: CreateWarehouseOptions = {}): Promise<number> {
    const warehouse = await this.prisma.warehouse.create({
      data: {
        name: options.name ?? `E2E warehouse ${this.suffix}`,
        type: options.type ?? WarehouseType.PRINCIPAL,
        description: options.description ?? `E2E fixture ${this.suffix}`,
      },
    });

    this.registerWarehouse(warehouse.id);
    return warehouse.id;
  }

  registerWarehouse(warehouseId: number): void {
    this.registerId(this.warehouseIds, warehouseId);
  }

  registerInventoryCount(inventoryCountId: number): void {
    this.registerId(this.inventoryCountIds, inventoryCountId);
  }

  createStockLevel(productId: number, warehouseId: number, quantity: number) {
    return this.prisma.stockLevel.create({
      data: { productId, warehouseId, quantity },
    });
  }

  async cleanup(): Promise<void> {
    await this.deleteOwnedInventoryCounts();
    await this.deleteOwnedMovements();
    await this.deleteOwnedStockLevels();
    await this.deleteOwnedAuditLogs();

    if (this.productIds.length > 0) {
      await this.prisma.product.deleteMany({
        where: { id: { in: this.productIds } },
      });
    }

    if (this.warehouseIds.length > 0) {
      await this.prisma.warehouse.deleteMany({
        where: { id: { in: this.warehouseIds } },
      });
    }

    if (this.categoryIds.length > 0) {
      await this.prisma.productCategory.deleteMany({
        where: { id: { in: this.categoryIds } },
      });
    }
  }

  registerLoginAuditLogIds(ids: readonly number[]): void {
    for (const id of ids) {
      this.registerId(this.auditLogIds, id);
    }
  }

  private registerId(ids: number[], id: number): void {
    if (Number.isSafeInteger(id) && id > 0 && !ids.includes(id)) {
      ids.push(id);
    }
  }

  private async deleteOwnedInventoryCounts(): Promise<void> {
    if (this.inventoryCountIds.length === 0) {
      return;
    }

    const lines = await this.prisma.inventoryCountLine.findMany({
      where: { inventoryCountId: { in: this.inventoryCountIds } },
      select: { id: true },
    });
    const lineIds = lines.map((line) => line.id);

    await this.prisma.auditLog.deleteMany({
      where: {
        entity: { startsWith: '/api/v1/inventory-counts' },
        entityId: { in: [...this.inventoryCountIds, ...lineIds] },
        userEmail: this.userEmail,
      },
    });

    await this.prisma.inventoryCountLine.deleteMany({
      where: { inventoryCountId: { in: this.inventoryCountIds } },
    });

    await this.prisma.inventoryCount.deleteMany({
      where: { id: { in: this.inventoryCountIds } },
    });
  }

  private async deleteOwnedMovements(): Promise<void> {
    if (this.productIds.length === 0 && this.warehouseIds.length === 0) {
      return;
    }

    const or: Prisma.StockMovementWhereInput[] = [];

    if (this.productIds.length > 0) {
      or.push({ productId: { in: this.productIds } });
    }

    if (this.warehouseIds.length > 0) {
      or.push({ warehouseId: { in: this.warehouseIds } });
    }

    const movements = await this.prisma.stockMovement.findMany({
      where: { OR: or },
      select: { id: true },
    });

    const movementIds = movements.map((movement) => movement.id);
    if (movementIds.length === 0) {
      return;
    }

    await this.prisma.alert.deleteMany({
      where: { movementId: { in: movementIds } },
    });

    await this.prisma.stockMovement.updateMany({
      where: {
        id: { in: movementIds },
        relatedMovementId: { not: null },
      },
      data: { relatedMovementId: null },
    });

    await this.prisma.auditLog.deleteMany({
      where: {
        action: { in: ['POST', 'PATCH', 'DELETE'] },
        entity: { startsWith: '/api/v1/stock-movements' },
        entityId: { in: movementIds },
        userEmail: this.userEmail,
      },
    });

    await this.prisma.stockMovement.deleteMany({
      where: { id: { in: movementIds } },
    });
  }

  private async deleteOwnedStockLevels(): Promise<void> {
    const or: Prisma.StockLevelWhereInput[] = [];

    if (this.productIds.length > 0) {
      or.push({ productId: { in: this.productIds } });
    }

    if (this.warehouseIds.length > 0) {
      or.push({ warehouseId: { in: this.warehouseIds } });
    }

    if (or.length === 0) {
      return;
    }

    await this.prisma.stockLevel.deleteMany({ where: { OR: or } });
  }

  private async deleteOwnedAuditLogs(): Promise<void> {
    if (this.productIds.length > 0) {
      await this.prisma.auditLog.deleteMany({
        where: {
          entity: '/api/v1/products',
          entityId: { in: this.productIds },
          userEmail: this.userEmail,
        },
      });
    }

    if (this.warehouseIds.length > 0) {
      await this.prisma.auditLog.deleteMany({
        where: {
          entity: '/api/v1/warehouses',
          entityId: { in: this.warehouseIds },
          userEmail: this.userEmail,
        },
      });
    }

    if (this.auditLogIds.length > 0) {
      await this.prisma.auditLog.deleteMany({
        where: { id: { in: this.auditLogIds } },
      });
    }
  }
}

export function createE2eFixtures(
  prisma: PrismaClient,
  label: string,
  role: E2eRole = 'ADMIN',
): E2eFixtures {
  return new E2eFixtures(prisma, { label, role });
}

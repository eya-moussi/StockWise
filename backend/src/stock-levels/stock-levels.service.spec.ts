/// <reference types="jest" />
import {
  Product,
  StockLevel,
  Warehouse,
  WarehouseType,
} from '@prisma/client';

import { PrismaService } from '../prisma/prisma.service';
import { StockLevelsService } from './stock-levels.service';

type StockLevelWithWarehouse = StockLevel & { warehouse: Warehouse };
type ProductWithStockLevels = Product & {
  stockLevels: StockLevelWithWarehouse[];
};

type PrismaMock = {
  product: { findMany: jest.Mock };
  warehouse: { findMany: jest.Mock };
};

const CREATED_AT = new Date('2026-01-01T00:00:00.000Z');

function makeWarehouse(id: number): Warehouse {
  return {
    id,
    name: `Warehouse ${id}`,
    type: WarehouseType.PRINCIPAL,
    description: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
  };
}

function makeProduct(
  id: number,
  minStock: number,
  stockLevels: StockLevelWithWarehouse[] = [],
): ProductWithStockLevels {
  return {
    id,
    reference: `PRODUCT-${id}`,
    name: `Product ${id}`,
    minStock,
    categoryId: 100,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    stockLevels,
  };
}

function makeLevel(
  id: number,
  productId: number,
  warehouseId: number,
  quantity: number,
  warehouse: Warehouse,
): StockLevelWithWarehouse {
  return {
    id,
    productId,
    warehouseId,
    quantity,
    warehouse,
  };
}

function productWithoutStockLevels(
  product: ProductWithStockLevels,
): Product {
  const { stockLevels, ...productFields } = product;

  return productFields;
}

describe('StockLevelsService', () => {
  let service: StockLevelsService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      product: { findMany: jest.fn().mockResolvedValue([]) },
      warehouse: { findMany: jest.fn().mockResolvedValue([]) },
    };

    service = new StockLevelsService(prisma as unknown as PrismaService);
  });

  function mockData(
    products: ProductWithStockLevels[],
    warehouses: Warehouse[],
  ): void {
    prisma.product.findMany.mockResolvedValue(products);
    prisma.warehouse.findMany.mockResolvedValue(warehouses);
  }

  it('uses the expected Prisma query arguments', async () => {
    await service.findLowStock();

    expect(prisma.product.findMany).toHaveBeenCalledWith({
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
    expect(prisma.warehouse.findMany).toHaveBeenCalledWith({
      orderBy: {
        id: 'asc',
      },
    });
  });

  it('includes a level whose quantity is below the minimum', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 10, [
      makeLevel(11, 1, warehouse.id, 5, warehouse),
    ]);
    mockData([product], [warehouse]);

    const result = await service.findLowStock();

    expect(result).toEqual([
      {
        id: 11,
        productId: 1,
        warehouseId: 1,
        quantity: 5,
        product: productWithoutStockLevels(product),
        warehouse,
      },
    ]);
  });

  it('includes a level whose quantity equals the minimum', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 10, [
      makeLevel(12, 1, warehouse.id, 10, warehouse),
    ]);
    mockData([product], [warehouse]);

    const result = await service.findLowStock();

    expect(result).toHaveLength(1);
    expect(result[0].quantity).toBe(10);
  });

  it('excludes a level whose quantity is above the minimum', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 10, [
      makeLevel(13, 1, warehouse.id, 11, warehouse),
    ]);
    mockData([product], [warehouse]);

    await expect(service.findLowStock()).resolves.toEqual([]);
  });

  it('excludes a zero quantity when the minimum is zero', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 0, [
      makeLevel(14, 1, warehouse.id, 0, warehouse),
    ]);
    mockData([product], [warehouse]);

    await expect(service.findLowStock()).resolves.toEqual([]);
  });

  it('excludes a positive quantity when the minimum is zero', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 0, [
      makeLevel(15, 1, warehouse.id, 10, warehouse),
    ]);
    mockData([product], [warehouse]);

    await expect(service.findLowStock()).resolves.toEqual([]);
  });

  it('includes a missing product/warehouse pair with id null and quantity 0', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 5);
    mockData([product], [warehouse]);

    const result = await service.findLowStock();

    expect(result).toEqual([
      {
        id: null,
        productId: 1,
        warehouseId: 1,
        quantity: 0,
        product: productWithoutStockLevels(product),
        warehouse,
      },
    ]);
  });

  it('evaluates a product independently across multiple warehouses', async () => {
    const warehouse1 = makeWarehouse(1);
    const warehouse2 = makeWarehouse(2);
    const warehouse3 = makeWarehouse(3);
    const product = makeProduct(1, 10, [
      makeLevel(16, 1, 1, 5, warehouse1),
      makeLevel(17, 1, 2, 11, warehouse2),
    ]);
    mockData([product], [warehouse1, warehouse2, warehouse3]);

    const result = await service.findLowStock();

    expect(result).toEqual([
      {
        id: 16,
        productId: 1,
        warehouseId: 1,
        quantity: 5,
        product: productWithoutStockLevels(product),
        warehouse: warehouse1,
      },
      {
        id: null,
        productId: 1,
        warehouseId: 3,
        quantity: 0,
        product: productWithoutStockLevels(product),
        warehouse: warehouse3,
      },
    ]);
  });

  it('includes a product with no stock levels for every warehouse', async () => {
    const warehouse1 = makeWarehouse(1);
    const warehouse2 = makeWarehouse(2);
    const product = makeProduct(1, 5);
    mockData([product], [warehouse1, warehouse2]);

    const result = await service.findLowStock();

    expect(result).toEqual([
      {
        id: null,
        productId: 1,
        warehouseId: 1,
        quantity: 0,
        product: productWithoutStockLevels(product),
        warehouse: warehouse1,
      },
      {
        id: null,
        productId: 1,
        warehouseId: 2,
        quantity: 0,
        product: productWithoutStockLevels(product),
        warehouse: warehouse2,
      },
    ]);
  });

  it('returns an empty result when there are no products with a positive minimum', async () => {
    mockData([], [makeWarehouse(1)]);

    await expect(service.findLowStock()).resolves.toEqual([]);
  });

  it('returns an empty result when there are no warehouses', async () => {
    mockData([makeProduct(1, 5)], []);

    await expect(service.findLowStock()).resolves.toEqual([]);
  });

  it('includes complete product and warehouse relations without nested stock levels', async () => {
    const warehouse = makeWarehouse(1);
    const product = makeProduct(1, 10, [
      makeLevel(18, 1, 1, 4, warehouse),
    ]);
    mockData([product], [warehouse]);

    const [result] = await service.findLowStock();

    expect(result.product).toEqual(productWithoutStockLevels(product));
    expect(result.product).not.toHaveProperty('stockLevels');
    expect(result.warehouse).toEqual(warehouse);
  });

  it('orders rows by product id ascending, then warehouse id ascending', async () => {
    const warehouse1 = makeWarehouse(1);
    const warehouse2 = makeWarehouse(2);
    const product1 = makeProduct(1, 5);
    const product2 = makeProduct(2, 5, [
      makeLevel(19, 2, 1, 3, warehouse1),
    ]);
    mockData([product2, product1], [warehouse2, warehouse1]);

    const result = await service.findLowStock();

    expect(
      result.map((row) => ({
        productId: row.productId,
        warehouseId: row.warehouseId,
      })),
    ).toEqual([
      { productId: 1, warehouseId: 1 },
      { productId: 1, warehouseId: 2 },
      { productId: 2, warehouseId: 1 },
      { productId: 2, warehouseId: 2 },
    ]);
  });
});

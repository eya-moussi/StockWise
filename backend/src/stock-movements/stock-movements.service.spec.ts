import { BadRequestException } from '@nestjs/common';
import { StockMovementsService } from './stock-movements.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCorrectionDto } from './dto/create-correction.dto';
import { CreateReturnDto, ReturnType } from './dto/create-return.dto';
import {
  CreateStockMovementDto,
  StockMovementType,
} from './dto/create-stock-movement.dto';
import { CreateTransferDto } from './dto/create-transfer.dto';
import { AnomalyDetectionService } from '../anomaly-detection/anomaly-detection.service';

describe('StockMovementsService', () => {
  let service: StockMovementsService;
  let prisma: any;
  let anomalyDetection: jest.Mocked<Pick<AnomalyDetectionService, 'detectAndRecord'>>;
  let transaction: any;
  let movementId: number;

  beforeEach(async () => {
    movementId = 0;
    transaction = {
      stockLevel: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        upsert: jest.fn().mockResolvedValue({}),
      },
      stockMovement: {
        create: jest.fn(async ({ data }) => ({ id: ++movementId, ...data })),
        update: jest.fn(async ({ where, data }) => ({ ...where, ...data })),
      },
    };
    prisma = {
      product: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      warehouse: { findUnique: jest.fn().mockResolvedValue({ id: 1 }) },
      location: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
      stockMovement: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn((arg) =>
        Array.isArray(arg) ? Promise.all(arg) : arg(transaction),
      ),
    };
    prisma.stockMovement.count = jest.fn().mockResolvedValue(0);
    anomalyDetection = {
      detectAndRecord: jest.fn().mockResolvedValue({
        status: 'normal',
        score: 0,
        threshold: 0,
        modelVersion: 'v3',
      }),
    };
    service = new StockMovementsService(
      prisma as PrismaService,
      anomalyDetection as unknown as AnomalyDetectionService,
    );
  });

  const movement: CreateStockMovementDto = {
    type: StockMovementType.IN,
    productId: 1,
    warehouseId: 2,
    quantity: 5,
    reference: 'test',
  };

  it('creates IN stock from an absent stock-level row as zero', async () => {
    await service.create(movement, 7);

    expect(transaction.stockLevel.upsert).toHaveBeenCalledWith({
      where: {
        productId_warehouseId: { productId: 1, warehouseId: 2 },
      },
      update: { quantity: { increment: 5 } },
      create: { productId: 1, warehouseId: 2, quantity: 5 },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'IN',
        quantity: 5,
        createdById: 7,
      }),
    });
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledTimes(1);
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'IN', quantity: 5 }),
    );
  });

  it('rejects generic movement types other than IN and OUT', async () => {
    await expect(
      service.create({ ...movement, type: 'TRANSFER' } as any, 7),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects OUT when no stock-level row has sufficient quantity', async () => {
    transaction.stockLevel.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.create(
        {
          ...movement,
          type: StockMovementType.OUT,
          quantity: 1,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
  });

  it('applies OUT with an atomic conditional decrement', async () => {
    await service.create(
      {
        ...movement,
        type: StockMovementType.OUT,
        quantity: 2,
      },
      7,
    );

    expect(transaction.stockLevel.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 1,
        warehouseId: 2,
        quantity: { gte: 2 },
      },
      data: { quantity: { decrement: 2 } },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'OUT',
        quantity: 2,
        createdById: 7,
      }),
    });
  });

  it('applies negative corrections as guarded decrements and records the signed delta', async () => {
    const correction: CreateCorrectionDto = {
      productId: 1,
      warehouseId: 2,
      quantity: -3,
      reason: 'Count discrepancy',
    };

    await service.createCorrection(correction, 7);

    expect(transaction.stockLevel.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 1,
        warehouseId: 2,
        quantity: { gte: 3 },
      },
      data: { quantity: { decrement: 3 } },
    });
    expect(transaction.stockMovement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        type: 'CORRECTION',
        quantity: -3,
        reason: 'Count discrepancy',
        createdById: 7,
      }),
    });
  });

  it('applies positive corrections as increments from zero', async () => {
    await service.createCorrection(
      {
        productId: 1,
        warehouseId: 2,
        quantity: 4,
      },
      7,
    );

    expect(transaction.stockLevel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: { quantity: { increment: 4 } },
        create: { productId: 1, warehouseId: 2, quantity: 4 },
      }),
    );
  });

  it('rejects zero corrections', async () => {
    await expect(
      service.createCorrection(
        {
          productId: 1,
          warehouseId: 2,
          quantity: 0,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a negative correction when the missing/available stock is insufficient', async () => {
    transaction.stockLevel.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createCorrection(
        {
          productId: 1,
          warehouseId: 2,
          quantity: -1,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
  });

  it('rejects a transfer to the same warehouse before starting a transaction', async () => {
    const transfer: CreateTransferDto = {
      productId: 1,
      fromWarehouseId: 2,
      toWarehouseId: 2,
      quantity: 1,
    };

    await expect(service.transfer(transfer, 7)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('updates both transfer stock levels and links both movements in one transaction', async () => {
    const transfer: CreateTransferDto = {
      productId: 1,
      fromWarehouseId: 2,
      toWarehouseId: 3,
      quantity: 4,
      reference: 'transfer-test',
    };

    await service.transfer(transfer, 7);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.stockLevel.updateMany).toHaveBeenCalledWith({
      where: {
        productId: 1,
        warehouseId: 2,
        quantity: { gte: 4 },
      },
      data: { quantity: { decrement: 4 } },
    });
    expect(transaction.stockLevel.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          productId_warehouseId: { productId: 1, warehouseId: 3 },
        },
        update: { quantity: { increment: 4 } },
      }),
    );
    expect(transaction.stockMovement.create).toHaveBeenCalledTimes(2);
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledTimes(2);
    expect(transaction.stockMovement.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({ createdById: 7 }),
      }),
    );
    expect(transaction.stockMovement.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({ createdById: 7 }),
      }),
    );
    expect(transaction.stockMovement.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { relatedMovementId: 2 },
    });
  });

  it.each([
    [ReturnType.RETURN_CLIENT, 'RETURN_CLIENT', 'increment'],
    [ReturnType.RETURN_SUPPLIER, 'RETURN_SUPPLIER', 'decrement'],
  ] as const)(
    'persists %s as %s and applies the stock %s',
    async (type, expectedType, stockEffect) => {
      const returned: CreateReturnDto = {
        type,
        productId: 1,
        warehouseId: 2,
        quantity: 2,
      };

      await service.createReturn(returned, 7);

      expect(transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: expectedType,
          quantity: 2,
          createdById: 7,
        }),
      });
      expect(anomalyDetection.detectAndRecord).toHaveBeenCalledWith(
        expect.objectContaining({ type: expectedType, quantity: 2 }),
      );

      if (stockEffect === 'increment') {
        expect(transaction.stockLevel.upsert).toHaveBeenCalledWith({
          where: {
            productId_warehouseId: { productId: 1, warehouseId: 2 },
          },
          update: { quantity: { increment: 2 } },
          create: { productId: 1, warehouseId: 2, quantity: 2 },
        });
        expect(transaction.stockLevel.updateMany).not.toHaveBeenCalled();
      } else {
        expect(transaction.stockLevel.updateMany).toHaveBeenCalledWith({
          where: {
            productId: 1,
            warehouseId: 2,
            quantity: { gte: 2 },
          },
          data: { quantity: { decrement: 2 } },
        });
        expect(transaction.stockLevel.upsert).not.toHaveBeenCalled();
      }
    },
  );

  it('rejects a supplier return when stock is insufficient without creating a movement', async () => {
    transaction.stockLevel.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createReturn(
        {
          type: ReturnType.RETURN_SUPPLIER,
          productId: 1,
          warehouseId: 2,
          quantity: 2,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
    expect(anomalyDetection.detectAndRecord).not.toHaveBeenCalled();
  });

  describe('findAll', () => {
    it('orders movements by createdAt desc, then id desc', async () => {
      await service.findAll({});

      expect(prisma.stockMovement.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      });
    });
  });

  describe('findDashboardMovements', () => {
    it('returns the latest five movements and total count', async () => {
      const data = [
        { id: 2, createdAt: new Date('2026-01-02T00:00:00.000Z') },
        { id: 1, createdAt: new Date('2026-01-01T00:00:00.000Z') },
      ];
      prisma.stockMovement.findMany.mockResolvedValueOnce(data);
      prisma.stockMovement.count.mockResolvedValueOnce(12);

      const result = await service.findDashboardMovements();

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.stockMovement.findMany).toHaveBeenCalledWith({
        take: 5,
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      });
      expect(prisma.stockMovement.count).toHaveBeenCalledTimes(1);
      expect(prisma.stockMovement.count).toHaveBeenCalledWith();
      expect(result).toEqual({ data, total: 12 });
    });
  });

  // --- Tests complémentaires ajoutés lors de l'audit J3 ---
  // Objectif : sécuriser les entrées et vérifier le comportement de findAll.

  it('rejects IN movement with a non-integer quantity', async () => {
    // Une quantité décimale pourrait corrompre le stock : on bloque avant toute transaction.
    await expect(
      service.create({ ...movement, quantity: 1.5 }, 7),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects OUT movement with zero quantity', async () => {
    await expect(
      service.create({ ...movement, type: StockMovementType.OUT, quantity: 0 }, 7),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects movement when the product does not exist', async () => {
    // Simule un produit introuvable : le service doit lever NotFoundException.
    prisma.product.findUnique.mockResolvedValue(null);

    await expect(service.create(movement, 7)).rejects.toBeInstanceOf(Error);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects movement when the warehouse does not exist', async () => {
    // Simule un entrepôt introuvable.
    prisma.warehouse.findUnique.mockResolvedValue(null);

    await expect(service.create(movement, 7)).rejects.toBeInstanceOf(Error);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects location that does not belong to the selected warehouse', async () => {
    // Une localité doit appartenir à l'entrepôt choisi pour éviter les mouvements incohérents.
    prisma.location.findFirst.mockResolvedValue(null);

    await expect(
      service.create({ ...movement, locationId: 99 }, 7),
    ).rejects.toBeInstanceOf(Error);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('findAll applies product, warehouse and location filters', async () => {
    const findMany = prisma.stockMovement.findMany;

    await service.findAll({ productId: 3, warehouseId: 4, locationId: 5 });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          productId: 3,
          warehouseId: 4,
          locationId: 5,
        },
        orderBy: [
          { createdAt: 'desc' },
          { id: 'desc' },
        ],
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      }),
    );
  });
});

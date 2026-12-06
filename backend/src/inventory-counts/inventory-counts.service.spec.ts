import {
  BadRequestException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { InventoryCountsService } from './inventory-counts.service';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateCountLineDto } from './dto/update-count-line.dto';
import { AnomalyDetectionService } from '../anomaly-detection/anomaly-detection.service';

function draftCount(lines: any[], status = 'DRAFT') {
  return {
    id: 5,
    status,
    warehouseId: 2,
    lines,
  };
}

function createPrismaMock() {
  const inventoryCountLine = {
    findUnique: jest.fn().mockResolvedValue({
      id: 1,
      systemQty: 0,
      inventoryCountId: 5,
      inventoryCount: { id: 5, status: 'DRAFT' },
    }),
    update: jest.fn().mockImplementation(({ data }) => Promise.resolve(data)),
  };

  const transaction = {
    $queryRaw: jest.fn().mockResolvedValue([{ id: 5, status: 'DRAFT' }]),
    inventoryCountLine,
    stockMovement: {
      create: jest.fn(async ({ data }) => ({
        id: 1,
        ...data,
        createdAt: new Date('2026-11-25T00:00:00Z'),
      })),
    },
    stockLevel: {
      upsert: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    inventoryCount: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUnique: jest.fn().mockResolvedValue({
        id: 5,
        status: 'VALIDATED',
        warehouseId: 2,
        lines: [],
      }),
    },
  };

  return {
    warehouse: {
      findUnique: jest.fn().mockResolvedValue({ id: 2 }),
    },
    product: {
      findMany: jest.fn().mockImplementation(({ where }) =>
        Promise.resolve(where.id.in.map((id: number) => ({ id }))),
      ),
    },
    stockLevel: {
      findMany: jest.fn(),
    },
    inventoryCount: {
      create: jest.fn().mockResolvedValue({ id: 10, status: 'DRAFT' }),
      findUnique: jest.fn(),
    },
    inventoryCountLine,
    $transaction: jest.fn((callback) => callback(transaction)),
    transaction,
  };
}

describe('InventoryCountsService', () => {
  let service: InventoryCountsService;
  let prisma: ReturnType<typeof createPrismaMock>;
  let anomalyDetection: jest.Mocked<
    Pick<AnomalyDetectionService, 'detectAndRecord'>
  >;

  beforeEach(async () => {
    prisma = createPrismaMock();
    anomalyDetection = {
      detectAndRecord: jest.fn().mockResolvedValue({
        status: 'normal',
        score: 0,
        threshold: 0,
        modelVersion: 'v3',
      }),
    };
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InventoryCountsService,
        {
          provide: PrismaService,
          useValue: prisma,
        },
        {
          provide: AnomalyDetectionService,
          useValue: anomalyDetection,
        },
      ],
    }).compile();

    service = module.get<InventoryCountsService>(InventoryCountsService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('create', () => {
    it('saves submitted counted quantities with a positive discrepancy', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
        { productId: 2, warehouseId: 2, quantity: 5 },
      ]);

      await service.create({
        warehouseId: 2,
        lines: [
          {
            productId: 1,
            countedQty: 13,
            justification: 'Extra units found during the count',
          },
        ],
      });

      expect(prisma.warehouse.findUnique).toHaveBeenCalledWith({
        where: { id: 2 },
        select: { id: true },
      });
      expect(prisma.product.findMany).toHaveBeenCalledWith({
        where: { id: { in: [1] } },
        select: { id: true },
      });
      expect(prisma.stockLevel.findMany).toHaveBeenCalledWith({
        where: { warehouseId: 2, productId: { in: [1] } },
      });
      expect(prisma.inventoryCount.create).toHaveBeenCalledWith({
        data: {
          warehouseId: 2,
          lines: {
            create: [
              {
                productId: 1,
                systemQty: 10,
                countedQty: 13,
                discrepancy: 3,
                justification: 'Extra units found during the count',
              },
            ],
          },
        },
        include: { lines: true },
      });
    });

    it('stores a negative discrepancy when the counted quantity is below system stock', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
      ]);

      await service.create({
        warehouseId: 2,
        lines: [
          {
            productId: 1,
            countedQty: 7,
            justification: 'Damaged units removed from stock',
          },
        ],
      });

      expect(prisma.inventoryCount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lines: {
              create: [
                {
                  productId: 1,
                  systemQty: 10,
                  countedQty: 7,
                  discrepancy: -3,
                  justification: 'Damaged units removed from stock',
                },
              ],
            },
          }),
        }),
      );
    });

    it('keeps a zero discrepancy for a zero counted quantity', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 0 },
      ]);

      await service.create({
        warehouseId: 2,
        lines: [{ productId: 1, countedQty: 0 }],
      });

      expect(prisma.inventoryCount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lines: {
              create: [
                {
                  productId: 1,
                  systemQty: 0,
                  countedQty: 0,
                  discrepancy: 0,
                },
              ],
            },
          }),
        }),
      );
    });

    it('rejects duplicate product IDs before querying or writing', async () => {
      await expect(
        service.create({
          warehouseId: 2,
          lines: [
            { productId: 1, countedQty: 5 },
            { productId: 1, countedQty: 6 },
          ],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.warehouse.findUnique).not.toHaveBeenCalled();
      expect(prisma.product.findMany).not.toHaveBeenCalled();
      expect(prisma.stockLevel.findMany).not.toHaveBeenCalled();
      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });

    it('uses a theoretical quantity of zero when no stock level exists', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
      ]);

      await service.create({
        warehouseId: 2,
        lines: [
          { productId: 1, countedQty: 10 },
          {
            productId: 9,
            countedQty: 3,
            justification: 'Unrecorded receipt',
          },
        ],
      });

      expect(prisma.inventoryCount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lines: {
              create: [
                {
                  productId: 1,
                  systemQty: 10,
                  countedQty: 10,
                  discrepancy: 0,
                },
                {
                  productId: 9,
                  systemQty: 0,
                  countedQty: 3,
                  discrepancy: 3,
                  justification: 'Unrecorded receipt',
                },
              ],
            },
          }),
        }),
      );
    });

    it('rejects a non-zero discrepancy without a justification', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
      ]);

      await expect(
        service.create({
          warehouseId: 2,
          lines: [{ productId: 1, countedQty: 11 }],
        }),
      ).rejects.toMatchObject({
        message:
          'Justification is required for a non-zero discrepancy (product 1)',
      });

      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });

    it('rejects a whitespace-only justification for a non-zero discrepancy', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
      ]);

      await expect(
        service.create({
          warehouseId: 2,
          lines: [{ productId: 1, countedQty: 11, justification: '   ' }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });

    it('stores a trimmed justification for a non-zero discrepancy', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([
        { productId: 1, warehouseId: 2, quantity: 10 },
      ]);

      await service.create({
        warehouseId: 2,
        lines: [
          {
            productId: 1,
            countedQty: 11,
            justification: '  Verified count  ',
          },
        ],
      });

      expect(prisma.inventoryCount.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            lines: {
              create: [
                expect.objectContaining({
                  discrepancy: 1,
                  justification: 'Verified count',
                }),
              ],
            },
          }),
        }),
      );
    });

    it('rejects unknown products before writing', async () => {
      prisma.stockLevel.findMany.mockResolvedValue([]);
      prisma.product.findMany.mockResolvedValue([]);

      await expect(
        service.create({
          warehouseId: 2,
          lines: [{ productId: 9, countedQty: 0 }],
        }),
      ).rejects.toMatchObject({
        message: 'Product(s) 9 do not exist',
      });

      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });

    it('rejects an unknown warehouse before writing', async () => {
      prisma.warehouse.findUnique.mockResolvedValue(null);

      await expect(
        service.create({
          warehouseId: 77,
          lines: [{ productId: 1, countedQty: 0 }],
        }),
      ).rejects.toMatchObject({
        message: 'Warehouse 77 does not exist',
      });

      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });

    it('rejects non-positive identifiers and invalid quantities', async () => {
      await expect(
        service.create({
          warehouseId: 0,
          lines: [{ productId: 1, countedQty: 0 }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.create({
          warehouseId: 2,
          lines: [{ productId: Number.NaN, countedQty: 0 }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      await expect(
        service.create({
          warehouseId: 2,
          lines: [{ productId: 1, countedQty: -1 }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect(prisma.inventoryCount.create).not.toHaveBeenCalled();
    });
  });

  describe('findOne', () => {
    it('returns the inventory count with its warehouse and products', async () => {
      const inventoryCount = {
        id: 5,
        status: 'DRAFT',
        warehouse: { id: 2, name: 'Main warehouse' },
        lines: [{ id: 1, product: { id: 1, name: 'Widget' } }],
      };
      prisma.inventoryCount.findUnique.mockResolvedValue(inventoryCount);

      await expect(service.findOne(5)).resolves.toBe(inventoryCount);

      expect(prisma.inventoryCount.findUnique).toHaveBeenCalledWith({
        where: { id: 5 },
        include: {
          warehouse: true,
          lines: { include: { product: true } },
        },
      });
    });

    it('throws NotFound when the inventory count does not exist', async () => {
      prisma.inventoryCount.findUnique.mockResolvedValue(null);

      await expect(service.findOne(5)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it.each([0, -1, Number.NaN, 1.5])(
      'rejects the invalid inventory count ID %p',
      async (id) => {
        await expect(service.findOne(id)).rejects.toBeInstanceOf(
          BadRequestException,
        );
        expect(prisma.inventoryCount.findUnique).not.toHaveBeenCalled();
      },
    );
  });

  describe('validate', () => {
    const positiveLine = {
      productId: 1,
      systemQty: 10,
      countedQty: 13,
      discrepancy: 3,
      justification: 'Verified count',
    };

    const negativeLine = {
      productId: 1,
      systemQty: 10,
      countedQty: 8,
      discrepancy: -2,
      justification: 'Verified count',
    };

    const mockCount = (count: any) => {
      prisma.inventoryCount.findUnique.mockResolvedValue(count);
      prisma.transaction.inventoryCount.findUnique.mockResolvedValue(
        count ? { ...count, status: 'VALIDATED' } : count,
      );
    };

    it('claims the count atomically, increments stock by the saved discrepancy and persists the author', async () => {
      mockCount(draftCount([positiveLine]));

      await expect(service.validate(5, 23)).resolves.toMatchObject({
        id: 5,
        status: 'VALIDATED',
      });

      expect(prisma.transaction.inventoryCount.updateMany).toHaveBeenCalledWith(
        {
          where: { id: 5, status: 'DRAFT' },
          data: { status: 'VALIDATED', validatedAt: expect.any(Date) },
        },
      );
      expect(prisma.transaction.stockLevel.upsert).toHaveBeenCalledWith({
        where: {
          productId_warehouseId: { productId: 1, warehouseId: 2 },
        },
        update: { quantity: { increment: 3 } },
        create: { productId: 1, warehouseId: 2, quantity: 3 },
      });
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'CORRECTION',
          direction: 'IN',
          quantity: 3,
          productId: 1,
          warehouseId: 2,
          createdById: 23,
        }),
      });
      expect(prisma.transaction.stockLevel.updateMany).not.toHaveBeenCalled();
      expect(anomalyDetection.detectAndRecord).toHaveBeenCalledTimes(1);
      expect(anomalyDetection.detectAndRecord).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'CORRECTION', quantity: 3 }),
      );
    });

    it('applies a guarded decrement for a count below system stock', async () => {
      mockCount(
        draftCount([
          {
            productId: 1,
            systemQty: 10,
            countedQty: 7,
            discrepancy: -3,
            justification: 'Verified count',
          },
        ]),
      );

      await service.validate(5, 23);

      expect(prisma.transaction.stockLevel.updateMany).toHaveBeenCalledWith({
        where: {
          productId: 1,
          warehouseId: 2,
          quantity: { gte: 3 },
        },
        data: { quantity: { decrement: 3 } },
      });
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          type: 'CORRECTION',
          direction: 'OUT',
          quantity: 3,
          productId: 1,
          warehouseId: 2,
          createdById: 23,
        }),
      });
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();

      const stockCall =
        prisma.transaction.stockLevel.updateMany.mock.invocationCallOrder[0];
      const movementCall =
        prisma.transaction.stockMovement.create.mock.invocationCallOrder[0];
      expect(stockCall).toBeLessThan(movementCall);
    });

    it('preserves a movement made after the count was created instead of assigning countedQty', async () => {
      // Count: system 10, counted 8 (delta -2). An IN movement then raises
      // stock to 15; validation must subtract 2 (-> 13), not overwrite with 8.
      mockCount(draftCount([negativeLine]));

      await service.validate(5, 23);

      expect(prisma.transaction.stockLevel.updateMany).toHaveBeenCalledWith({
        where: {
          productId: 1,
          warehouseId: 2,
          quantity: { gte: 2 },
        },
        data: { quantity: { decrement: 2 } },
      });
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          direction: 'OUT',
          quantity: 2,
        }),
      });
    });

    it('rejects insufficient stock before recording a negative correction', async () => {
      mockCount(draftCount([negativeLine]));
      prisma.transaction.stockLevel.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.validate(5, 23)).rejects.toMatchObject({
        message: 'Insufficient stock',
      });

      expect(prisma.transaction.stockMovement.create).not.toHaveBeenCalled();
      // Only the fresh read after the claim; no final re-read on failure.
      expect(
        prisma.transaction.inventoryCount.findUnique,
      ).toHaveBeenCalledTimes(1);
    });

    it('does not create a correction movement when counted stock is unchanged', async () => {
      mockCount(
        draftCount([
          {
            productId: 1,
            systemQty: 10,
            countedQty: 10,
            discrepancy: 0,
          },
        ]),
      );

      await service.validate(5, 23);

      expect(prisma.transaction.stockMovement.create).not.toHaveBeenCalled();
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();
      expect(prisma.transaction.stockLevel.updateMany).not.toHaveBeenCalled();
    });

    it('rejects a missing count before starting a transaction', async () => {
      mockCount(null);

      await expect(service.validate(5, 23)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('rejects an already validated count before starting a transaction', async () => {
      mockCount(draftCount([positiveLine], 'VALIDATED'));

      await expect(service.validate(5, 23)).rejects.toMatchObject({
        message: 'Inventory count already validated',
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('allows only one of two concurrent validations to create a correction', async () => {
      mockCount(draftCount([positiveLine]));
      prisma.transaction.inventoryCount.updateMany
        .mockResolvedValueOnce({ count: 1 })
        .mockResolvedValueOnce({ count: 0 });

      const results = await Promise.allSettled([
        service.validate(5, 23),
        service.validate(5, 24),
      ]);

      expect(results[0].status).toBe('fulfilled');
      expect(results[1].status).toBe('rejected');
      expect((results[1] as PromiseRejectedResult).reason).toBeInstanceOf(
        BadRequestException,
      );
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.stockLevel.upsert).toHaveBeenCalledTimes(1);
    });

    it('rejects a discrepancy without justification using the freshly fetched lines', async () => {
      mockCount(draftCount([positiveLine]));
      prisma.transaction.inventoryCount.findUnique.mockResolvedValue(
        draftCount([{ ...positiveLine, justification: undefined }]),
      );

      await expect(service.validate(5, 23)).rejects.toMatchObject({
        message: 'Missing justification',
      });
      expect(prisma.transaction.inventoryCount.updateMany).toHaveBeenCalled();
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();
      expect(prisma.transaction.stockMovement.create).not.toHaveBeenCalled();
    });

    it('rejects a stored whitespace-only justification', async () => {
      mockCount(draftCount([{ ...positiveLine, justification: '   ' }]));

      await expect(service.validate(5, 23)).rejects.toMatchObject({
        message: 'Missing justification',
      });
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();
      expect(prisma.transaction.stockMovement.create).not.toHaveBeenCalled();
    });

    it('stores the trimmed justification on the correction movement', async () => {
      mockCount(
        draftCount([{ ...positiveLine, justification: '  Verified count  ' }]),
      );

      await service.validate(5, 23);

      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          reason: 'Verified count',
        }),
      });
    });

    it('rejects invalid inventory and user identifiers before querying', async () => {
      await expect(service.validate(Number.NaN, 23)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(service.validate(5, Number.NaN)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.inventoryCount.findUnique).not.toHaveBeenCalled();
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('uses the freshly fetched lines for stock corrections after the claim', async () => {
      mockCount(draftCount([positiveLine]));
      const updatedLine = {
        ...positiveLine,
        countedQty: 16,
        discrepancy: 6,
        justification: 'Recounted after update',
      };
      prisma.transaction.inventoryCount.findUnique.mockResolvedValue(
        draftCount([updatedLine], 'VALIDATED'),
      );

      await service.validate(5, 23);

      expect(prisma.transaction.stockLevel.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.stockLevel.upsert).toHaveBeenCalledWith({
        where: {
          productId_warehouseId: { productId: 1, warehouseId: 2 },
        },
        update: { quantity: { increment: 6 } },
        create: { productId: 1, warehouseId: 2, quantity: 6 },
      });
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          quantity: 6,
          reason: 'Recounted after update',
          productId: 1,
          warehouseId: 2,
          createdById: 23,
        }),
      });

      expect(
        prisma.transaction.inventoryCount.updateMany.mock
          .invocationCallOrder[0],
      ).toBeLessThan(
        prisma.transaction.inventoryCount.findUnique.mock
          .invocationCallOrder[0],
      );
    });
  });

  describe('parent-row locking', () => {
    const lockedLine = (systemQty: number, status = 'DRAFT') => ({
      id: 1,
      systemQty,
      inventoryCountId: 5,
      inventoryCount: { id: 5, status },
    });

    const correctionLine = {
      productId: 1,
      systemQty: 10,
      countedQty: 13,
      discrepancy: 3,
      justification: 'Verified count',
    };

    it('rejects updateLine when the locked parent is VALIDATED', async () => {
      prisma.inventoryCountLine.findUnique.mockResolvedValue(
        lockedLine(10, 'DRAFT'),
      );
      prisma.transaction.$queryRaw.mockResolvedValue([
        { id: 5, status: 'VALIDATED' },
      ]);

      await expect(service.updateLine(1, 12, 'Recount')).rejects.toMatchObject({
        message: 'Cannot modify lines of a validated inventory count',
      });

      expect(prisma.inventoryCountLine.update).not.toHaveBeenCalled();
    });

    it('computes the discrepancy from the line re-read after the lock', async () => {
      prisma.inventoryCountLine.findUnique
        .mockResolvedValueOnce(lockedLine(10))
        .mockResolvedValueOnce(lockedLine(12));

      await expect(service.updateLine(1, 15, 'Recount')).resolves.toMatchObject(
        {
          countedQty: 15,
          discrepancy: 3,
          justification: 'Recount',
        },
      );

      expect(prisma.inventoryCountLine.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          countedQty: 15,
          discrepancy: 3,
          justification: 'Recount',
        },
      });
    });

    it('checks justification using the fresh post-lock discrepancy', async () => {
      prisma.inventoryCountLine.findUnique
        .mockResolvedValueOnce(lockedLine(15))
        .mockResolvedValueOnce(lockedLine(12));

      await expect(service.updateLine(1, 15)).rejects.toMatchObject({
        message: 'Justification is required for discrepancy',
      });

      expect(prisma.inventoryCountLine.update).not.toHaveBeenCalled();
    });

    it('rejects a whitespace-only justification for a discrepancy', async () => {
      prisma.inventoryCountLine.findUnique
        .mockResolvedValueOnce(lockedLine(10))
        .mockResolvedValueOnce(lockedLine(10));

      await expect(service.updateLine(1, 12, '   ')).rejects.toMatchObject({
        message: 'Justification is required for discrepancy',
      });

      expect(prisma.inventoryCountLine.update).not.toHaveBeenCalled();
    });

    it('stores a trimmed justification for a discrepancy', async () => {
      prisma.inventoryCountLine.findUnique
        .mockResolvedValueOnce(lockedLine(10))
        .mockResolvedValueOnce(lockedLine(10));

      await expect(
        service.updateLine(1, 12, '  Verified count  '),
      ).resolves.toMatchObject({
        countedQty: 12,
        discrepancy: 2,
        justification: 'Verified count',
      });

      expect(prisma.inventoryCountLine.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          countedQty: 12,
          discrepancy: 2,
          justification: 'Verified count',
        },
      });
    });

    it('clears the justification when the discrepancy returns to zero', async () => {
      prisma.inventoryCountLine.findUnique
        .mockResolvedValueOnce(lockedLine(10))
        .mockResolvedValueOnce(lockedLine(10));

      await service.updateLine(1, 10);

      expect(prisma.inventoryCountLine.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: {
          countedQty: 10,
          discrepancy: 0,
          justification: null,
        },
      });
    });

    it.each([0, -1, Number.NaN, 1.5])(
      'rejects the invalid line ID %p before querying or writing',
      async (lineId) => {
        await expect(service.updateLine(lineId, 10)).rejects.toBeInstanceOf(
          BadRequestException,
        );

        expect(prisma.inventoryCountLine.findUnique).not.toHaveBeenCalled();
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it('acquires the parent lock before updating a line', async () => {
      await service.updateLine(1, 0);

      expect(
        prisma.transaction.$queryRaw.mock.invocationCallOrder[0],
      ).toBeLessThan(
        prisma.inventoryCountLine.update.mock.invocationCallOrder[0],
      );

      const [sql, countId] = prisma.transaction.$queryRaw.mock.calls[0];
      expect(sql.join('')).toContain('FOR UPDATE');
      expect(countId).toBe(5);
    });

    it('acquires the parent lock before claiming a count for validation', async () => {
      prisma.inventoryCount.findUnique.mockResolvedValue(
        draftCount([correctionLine]),
      );
      prisma.transaction.inventoryCount.findUnique.mockResolvedValue(
        draftCount([correctionLine], 'VALIDATED'),
      );

      await service.validate(5, 23);

      expect(
        prisma.transaction.$queryRaw.mock.invocationCallOrder[0],
      ).toBeLessThan(
        prisma.transaction.inventoryCount.updateMany.mock
          .invocationCallOrder[0],
      );
    });

    it('rejects validate when the locked parent is already VALIDATED', async () => {
      prisma.inventoryCount.findUnique.mockResolvedValue(
        draftCount([correctionLine]),
      );
      prisma.transaction.$queryRaw.mockResolvedValue([
        { id: 5, status: 'VALIDATED' },
      ]);

      await expect(service.validate(5, 23)).rejects.toMatchObject({
        message: 'Inventory count already validated',
      });

      expect(
        prisma.transaction.inventoryCount.updateMany,
      ).not.toHaveBeenCalled();
      expect(prisma.transaction.stockLevel.upsert).not.toHaveBeenCalled();
      expect(prisma.transaction.stockLevel.updateMany).not.toHaveBeenCalled();
      expect(prisma.transaction.stockMovement.create).not.toHaveBeenCalled();
    });

    it('allows only the validation that locks a DRAFT count to apply corrections', async () => {
      prisma.inventoryCount.findUnique.mockResolvedValue(
        draftCount([correctionLine]),
      );
      prisma.transaction.inventoryCount.findUnique.mockResolvedValue(
        draftCount([correctionLine], 'VALIDATED'),
      );
      prisma.transaction.$queryRaw
        .mockResolvedValueOnce([{ id: 5, status: 'DRAFT' }])
        .mockResolvedValueOnce([{ id: 5, status: 'VALIDATED' }]);

      const results = await Promise.allSettled([
        service.validate(5, 23),
        service.validate(5, 24),
      ]);

      expect(results[0].status).toBe('fulfilled');
      expect(results[1].status).toBe('rejected');
      expect((results[1] as PromiseRejectedResult).reason).toMatchObject({
        message: 'Inventory count already validated',
      });
      expect(
        prisma.transaction.inventoryCount.updateMany,
      ).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.stockLevel.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.transaction.stockMovement.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('countedQty validation', () => {
    const validationPipe = new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    });

    const validateDto = (countedQty: number) =>
      validationPipe.transform(
        { countedQty },
        {
          type: 'body',
          metatype: UpdateCountLineDto,
          data: '',
        },
      );

    it('rejects negative values in DTO validation', async () => {
      await expect(validateDto(-1)).rejects.toBeInstanceOf(BadRequestException);
    });

    it.each([0, 5])('accepts %i in DTO validation', async (countedQty) => {
      await expect(validateDto(countedQty)).resolves.toMatchObject({
        countedQty,
      });
    });

    it('rejects negative values before querying or writing through the service', async () => {
      await expect(service.updateLine(1, -1)).rejects.toBeInstanceOf(
        BadRequestException,
      );

      expect(prisma.inventoryCountLine.findUnique).not.toHaveBeenCalled();
      expect(prisma.inventoryCountLine.update).not.toHaveBeenCalled();
    });

    it('accepts zero and preserves a zero discrepancy', async () => {
      await expect(service.updateLine(1, 0)).resolves.toMatchObject({
        countedQty: 0,
        discrepancy: 0,
      });

      expect(prisma.inventoryCountLine.findUnique).toHaveBeenCalledWith({
        where: { id: 1 },
        include: { inventoryCount: true },
      });
    });

    it('accepts positive quantities and keeps discrepancy behavior', async () => {
      prisma.inventoryCountLine.findUnique.mockResolvedValue({
        id: 1,
        systemQty: 3,
        inventoryCountId: 5,
        inventoryCount: { id: 5, status: 'DRAFT' },
      });

      await expect(
        service.updateLine(1, 5, 'Counted stock'),
      ).resolves.toMatchObject({
        countedQty: 5,
        discrepancy: 2,
        justification: 'Counted stock',
      });
    });

    it('rejects modifications to a line of a validated inventory count', async () => {
      prisma.inventoryCountLine.findUnique.mockResolvedValue({
        id: 1,
        systemQty: 10,
        inventoryCountId: 5,
        inventoryCount: { id: 5, status: 'VALIDATED' },
      });
      prisma.transaction.$queryRaw.mockResolvedValue([
        { id: 5, status: 'VALIDATED' },
      ]);

      await expect(
        service.updateLine(1, 5, 'Counted stock'),
      ).rejects.toMatchObject({
        message: 'Cannot modify lines of a validated inventory count',
      });

      expect(prisma.inventoryCountLine.update).not.toHaveBeenCalled();
    });
  });
});

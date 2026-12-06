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
import { MovementDirection } from './dto/movement-direction.enum';
import {
  AnomalyDetectionService,
  DetectedMovement,
  DetectionOutcome,
} from '../anomaly-detection/anomaly-detection.service';

type MovementRecord = DetectedMovement & {
  createdById: number;
  direction: MovementDirection;
  reference: string;
  locationId?: number | null;
  externalReference?: string | null;
  reason?: string | null;
  relatedMovementId?: number | null;
};

type MovementCreateData = Pick<
  MovementRecord,
  | 'type'
  | 'direction'
  | 'quantity'
  | 'reference'
  | 'productId'
  | 'warehouseId'
  | 'createdById'
> & {
  locationId?: number | null;
  externalReference?: string | null;
  reason?: string | null;
  relatedMovementId?: number | null;
};

type FindManyArgs = {
  where?: Record<string, unknown>;
  orderBy?: unknown[];
  include?: Record<string, boolean>;
  take?: number;
};

type StockLevelMock = {
  updateMany: jest.Mock<
    Promise<{ count: number }>,
    [args: { where: Record<string, unknown>; data: Record<string, unknown> }]
  >;
  upsert: jest.Mock<Promise<unknown>, [args: Record<string, unknown>]>;
};

type StockMovementMock = {
  create: jest.Mock<
    Promise<MovementRecord>,
    [args: { data: MovementCreateData }]
  >;
  update: jest.Mock<
    Promise<MovementRecord>,
    [args: { where: { id: number }; data: { relatedMovementId: number } }]
  >;
  findMany: jest.Mock<Promise<MovementRecord[]>, [args?: FindManyArgs]>;
  findUnique: jest.Mock<
    Promise<MovementRecord | null>,
    [args: { where: { id: number }; include?: Record<string, boolean> }]
  >;
  count: jest.Mock<Promise<number>, []>;
};

type TransactionClient = {
  stockLevel: StockLevelMock;
  stockMovement: Pick<StockMovementMock, 'create' | 'update'>;
  $queryRaw: jest.Mock;
};

type TransactionArg =
  ((tx: TransactionClient) => Promise<unknown>) | readonly Promise<unknown>[];

type LookupMock = jest.Mock<
  Promise<{ id: number } | null>,
  [args: { where: Record<string, unknown> }]
>;

type PrismaMock = {
  product: { findUnique: LookupMock };
  warehouse: { findUnique: LookupMock };
  location: { findFirst: LookupMock };
  stockMovement: StockMovementMock;
  $transaction: jest.Mock<Promise<unknown>, [arg: TransactionArg]>;
};

const anyNumber: unknown = expect.any(Number);

describe('StockMovementsService', () => {
  let service: StockMovementsService;
  let prisma: PrismaMock;
  let anomalyDetection: jest.Mocked<
    Pick<AnomalyDetectionService, 'detectAndRecord'>
  >;
  let transaction: TransactionClient;
  let movementId: number;
  let referenceCounter: number;

  beforeEach(() => {
    movementId = 0;
    referenceCounter = 0;
    const movementsById = new Map<number, MovementRecord>();

    transaction = {
      $queryRaw: jest.fn(() =>
        Promise.resolve([{ lastValue: ++referenceCounter }]),
      ),
      stockLevel: {
        updateMany: jest.fn<
          Promise<{ count: number }>,
          [
            args: {
              where: Record<string, unknown>;
              data: Record<string, unknown>;
            },
          ]
        >(() => Promise.resolve({ count: 1 })),
        upsert: jest.fn<Promise<unknown>, [args: Record<string, unknown>]>(() =>
          Promise.resolve({}),
        ),
      },
      stockMovement: {
        create: jest.fn<
          Promise<MovementRecord>,
          [args: { data: MovementCreateData }]
        >(({ data }) => {
          const record: MovementRecord = {
            id: ++movementId,
            type: data.type,
            direction: data.direction,
            quantity: data.quantity,
            reference: data.reference,
            productId: data.productId,
            warehouseId: data.warehouseId,
            createdById: data.createdById,
            createdAt: new Date(),
            ...(data.locationId !== undefined
              ? { locationId: data.locationId }
              : {}),
            ...(data.externalReference !== undefined
              ? { externalReference: data.externalReference }
              : {}),
            ...(data.reason !== undefined ? { reason: data.reason } : {}),
            ...(data.relatedMovementId !== undefined
              ? { relatedMovementId: data.relatedMovementId }
              : {}),
          };
          movementsById.set(record.id, record);
          return Promise.resolve(record);
        }),
        update: jest.fn<
          Promise<MovementRecord>,
          [args: { where: { id: number }; data: { relatedMovementId: number } }]
        >(({ where, data }) => {
          const existing = movementsById.get(where.id);
          if (!existing) {
            throw new Error(`Movement ${where.id} was not created`);
          }
          const updated: MovementRecord = {
            ...existing,
            relatedMovementId: data.relatedMovementId,
          };
          movementsById.set(updated.id, updated);
          return Promise.resolve(updated);
        }),
      },
    };

    const findExisting = () =>
      jest.fn<
        Promise<{ id: number } | null>,
        [args: { where: Record<string, unknown> }]
      >(() => Promise.resolve({ id: 1 }));

    prisma = {
      product: { findUnique: findExisting() },
      warehouse: { findUnique: findExisting() },
      location: { findFirst: findExisting() },
      stockMovement: {
        create: transaction.stockMovement.create,
        update: transaction.stockMovement.update,
        findMany: jest.fn<Promise<MovementRecord[]>, [args?: FindManyArgs]>(
          () => Promise.resolve([]),
        ),
        findUnique: jest.fn<
          Promise<MovementRecord | null>,
          [args: { where: { id: number }; include?: Record<string, boolean> }]
        >(() => Promise.resolve(null)),
        count: jest.fn<Promise<number>, []>(() => Promise.resolve(0)),
      },
      $transaction: jest.fn<Promise<unknown>, [arg: TransactionArg]>((arg) =>
        typeof arg === 'function' ? arg(transaction) : Promise.all(arg),
      ),
    };
    anomalyDetection = {
      detectAndRecord: jest.fn<Promise<DetectionOutcome>, [DetectedMovement]>(
        () =>
          Promise.resolve({
            status: 'normal',
            score: 0,
            threshold: 0,
            modelVersion: 'v3',
          }),
      ),
    };
    service = new StockMovementsService(
      prisma as unknown as PrismaService,
      anomalyDetection as unknown as AnomalyDetectionService,
    );
  });

  const movement: CreateStockMovementDto = {
    type: StockMovementType.IN,
    productId: 1,
    warehouseId: 2,
    quantity: 5,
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
      }) as unknown,
    });
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledTimes(1);
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'IN', quantity: 5 }),
    );
  });

  it('rejects generic movement types other than IN and OUT', async () => {
    const invalidMovement: CreateStockMovementDto = {
      ...movement,
      type: 'TRANSFER' as StockMovementType,
    };

    await expect(service.create(invalidMovement, 7)).rejects.toBeInstanceOf(
      BadRequestException,
    );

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
      }) as unknown,
    });
  });

  it('applies OUT corrections as guarded decrements with a positive quantity', async () => {
    const correction: CreateCorrectionDto = {
      productId: 1,
      warehouseId: 2,
      quantity: 3,
      direction: MovementDirection.OUT,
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
        direction: 'OUT',
        quantity: 3,
        reason: 'Count discrepancy',
        createdById: 7,
      }) as unknown,
    });
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'CORRECTION', quantity: 3 }),
    );
  });

  it('applies IN corrections as increments from zero', async () => {
    await service.createCorrection(
      {
        productId: 1,
        warehouseId: 2,
        quantity: 4,
        direction: MovementDirection.IN,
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
          direction: MovementDirection.IN,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects an OUT correction when the available stock is insufficient', async () => {
    transaction.stockLevel.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.createCorrection(
        {
          productId: 1,
          warehouseId: 2,
          quantity: 1,
          direction: MovementDirection.OUT,
        },
        7,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(transaction.stockMovement.create).not.toHaveBeenCalled();
  });

  it('returns the persisted movement when anomaly detection is skipped', async () => {
    anomalyDetection.detectAndRecord.mockResolvedValueOnce({
      status: 'skipped',
      reason: 'non_2xx',
      detail: 'AI service responded with status 422',
    });

    const result = await service.createCorrection(
      {
        productId: 1,
        warehouseId: 2,
        quantity: 2,
        direction: MovementDirection.OUT,
      },
      7,
    );

    expect(result).toMatchObject({
      id: anyNumber,
      type: 'CORRECTION',
      direction: 'OUT',
      quantity: 2,
    });
    expect(transaction.stockLevel.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { quantity: { decrement: 2 } },
      }),
    );
    expect(transaction.stockMovement.create).toHaveBeenCalledTimes(1);
    expect(anomalyDetection.detectAndRecord).toHaveBeenCalledTimes(1);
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
        data: expect.objectContaining({ createdById: 7 }) as unknown,
      }),
    );
    expect(transaction.stockMovement.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({ createdById: 7 }) as unknown,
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
        }) as unknown,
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

  describe('findOne', () => {
    it('returns the movement with product, warehouse and location', async () => {
      const record = {
        id: 12,
        type: 'IN',
        direction: 'IN',
        quantity: 5,
        reference: 'ENT-2026-000001',
        productId: 1,
        warehouseId: 2,
        createdById: 7,
        createdAt: new Date(),
      } as MovementRecord;
      prisma.stockMovement.findUnique.mockResolvedValueOnce(record);

      const result = await service.findOne(12);

      expect(prisma.stockMovement.findUnique).toHaveBeenCalledWith({
        where: { id: 12 },
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      });
      expect(result).toBe(record);
    });

    it('throws when the movement does not exist', async () => {
      await expect(service.findOne(999)).rejects.toBeInstanceOf(Error);
    });
  });

  describe('findAll', () => {
    it('orders movements by createdAt desc, then id desc', async () => {
      await service.findAll({});

      expect(prisma.stockMovement.findMany).toHaveBeenCalledWith({
        where: {},
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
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
      service.create(
        { ...movement, type: StockMovementType.OUT, quantity: 0 },
        7,
      ),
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
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      }),
    );
  });
});

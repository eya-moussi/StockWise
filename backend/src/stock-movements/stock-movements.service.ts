import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import {
  MovementDirection as PrismaMovementDirection,
  Prisma,
  StockMovementType as PrismaStockMovementType,
} from '@prisma/client';

import { CreateTransferDto } from './dto/create-transfer.dto';
import { PrismaService } from '../prisma/prisma.service';
import { CreateReturnDto, ReturnType } from './dto/create-return.dto';
import { CreateCorrectionDto } from './dto/create-correction.dto';
import { MovementDirection } from './dto/movement-direction.enum';
import {
  CreateStockMovementDto,
  StockMovementType,
} from './dto/create-stock-movement.dto';
import { QueryStockMovementDto } from './dto/query-stock-movement.dto';
import { AnomalyDetectionService } from '../anomaly-detection/anomaly-detection.service';
import { nextMovementReference } from './movement-reference.util';

type CreateSingleMovementParams = {
  productId: number;
  warehouseId: number;
  quantity: number;
  type: PrismaStockMovementType;
  direction: PrismaMovementDirection;
  createdById: number;
  locationId?: number;
  externalReference?: string;
  reason?: string;
};

@Injectable()
export class StockMovementsService {
  constructor(
    private prisma: PrismaService,
    private readonly anomalyDetection: AnomalyDetectionService,
  ) {}

  async create(dto: CreateStockMovementDto, createdById: number) {
    if (
      dto.type !== StockMovementType.IN &&
      dto.type !== StockMovementType.OUT
    ) {
      throw new BadRequestException('Only IN and OUT movements are allowed');
    }

    const isIn = dto.type === StockMovementType.IN;

    return this.createSingleMovement({
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      locationId: dto.locationId,
      quantity: dto.quantity,
      externalReference: dto.externalReference,
      type: isIn ? PrismaStockMovementType.IN : PrismaStockMovementType.OUT,
      direction: isIn
        ? PrismaMovementDirection.IN
        : PrismaMovementDirection.OUT,
      createdById,
    });
  }

  async createCorrection(dto: CreateCorrectionDto, createdById: number) {
    return this.createSingleMovement({
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      quantity: dto.quantity,
      externalReference: dto.externalReference,
      reason: dto.reason,
      type: PrismaStockMovementType.CORRECTION,
      direction:
        dto.direction === MovementDirection.OUT
          ? PrismaMovementDirection.OUT
          : PrismaMovementDirection.IN,
      createdById,
    });
  }

  async createReturn(dto: CreateReturnDto, createdById: number) {
    const isClient = dto.type === ReturnType.RETURN_CLIENT;

    return this.createSingleMovement({
      productId: dto.productId,
      warehouseId: dto.warehouseId,
      quantity: dto.quantity,
      externalReference: dto.externalReference,
      type: isClient
        ? PrismaStockMovementType.RETURN_CLIENT
        : PrismaStockMovementType.RETURN_SUPPLIER,
      direction: isClient
        ? PrismaMovementDirection.IN
        : PrismaMovementDirection.OUT,
      createdById,
    });
  }

  private async createSingleMovement(params: CreateSingleMovementParams) {
    const {
      productId,
      warehouseId,
      locationId,
      quantity,
      type,
      direction,
      externalReference,
      reason,
      createdById,
    } = params;

    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new BadRequestException('Quantity must be a positive integer');
    }

    await this.assertReferencesExist(productId, warehouseId, locationId);

    const movement = await this.prisma.$transaction(async (tx) => {
      const reference = await nextMovementReference(tx, type);

      await this.applyStockEffect(tx, {
        productId,
        warehouseId,
        quantity,
        direction,
      });

      return tx.stockMovement.create({
        data: {
          type,
          direction,
          quantity,
          reference,
          externalReference,
          reason,
          productId,
          warehouseId,
          locationId,
          createdById,
        },
      });
    });

    await this.anomalyDetection.detectAndRecord(movement);
    return movement;
  }

  async transfer(dto: CreateTransferDto, createdById: number) {
    if (
      !Number.isInteger(dto.quantity) ||
      dto.quantity <= 0 ||
      !Number.isInteger(dto.fromWarehouseId) ||
      dto.fromWarehouseId <= 0 ||
      !Number.isInteger(dto.toWarehouseId) ||
      dto.toWarehouseId <= 0
    ) {
      throw new BadRequestException(
        'Transfer values must be positive integers',
      );
    }
    if (dto.fromWarehouseId === dto.toWarehouseId) {
      throw new BadRequestException(
        'Source and destination warehouses must be different',
      );
    }

    await this.assertReferencesExist(dto.productId, dto.fromWarehouseId);
    await this.assertReferencesExist(dto.productId, dto.toWarehouseId);

    const result = await this.prisma.$transaction(async (tx) => {
      const baseReference = await nextMovementReference(
        tx,
        PrismaStockMovementType.TRANSFER,
      );

      await this.applyStockEffect(tx, {
        productId: dto.productId,
        warehouseId: dto.fromWarehouseId,
        quantity: dto.quantity,
        direction: PrismaMovementDirection.OUT,
      });

      const outMovement = await tx.stockMovement.create({
        data: {
          type: PrismaStockMovementType.TRANSFER,
          direction: PrismaMovementDirection.OUT,
          quantity: dto.quantity,
          reference: `${baseReference}-OUT`,
          externalReference: dto.externalReference,
          productId: dto.productId,
          warehouseId: dto.fromWarehouseId,
          createdById,
        },
      });

      await this.applyStockEffect(tx, {
        productId: dto.productId,
        warehouseId: dto.toWarehouseId,
        quantity: dto.quantity,
        direction: PrismaMovementDirection.IN,
      });

      const inMovement = await tx.stockMovement.create({
        data: {
          type: PrismaStockMovementType.TRANSFER,
          direction: PrismaMovementDirection.IN,
          quantity: dto.quantity,
          reference: `${baseReference}-IN`,
          externalReference: dto.externalReference,
          productId: dto.productId,
          warehouseId: dto.toWarehouseId,
          relatedMovementId: outMovement.id,
          createdById,
        },
      });

      const linkedOutMovement = await tx.stockMovement.update({
        where: { id: outMovement.id },
        data: { relatedMovementId: inMovement.id },
      });

      return { outMovement: linkedOutMovement, inMovement };
    });

    await this.anomalyDetection.detectAndRecord(result.outMovement);
    await this.anomalyDetection.detectAndRecord(result.inMovement);
    return result;
  }

  private async applyStockEffect(
    tx: Prisma.TransactionClient,
    params: {
      productId: number;
      warehouseId: number;
      quantity: number;
      direction: PrismaMovementDirection;
    },
  ) {
    const { productId, warehouseId, quantity, direction } = params;

    if (direction === PrismaMovementDirection.OUT) {
      const result = await tx.stockLevel.updateMany({
        where: {
          productId,
          warehouseId,
          quantity: { gte: quantity },
        },
        data: {
          quantity: { decrement: quantity },
        },
      });

      if (result.count !== 1) {
        throw new BadRequestException('Insufficient stock');
      }

      return;
    }

    await tx.stockLevel.upsert({
      where: {
        productId_warehouseId: { productId, warehouseId },
      },
      update: {
        quantity: { increment: quantity },
      },
      create: {
        productId,
        warehouseId,
        quantity,
      },
    });
  }

  private async assertReferencesExist(
    productId: number,
    warehouseId: number,
    locationId?: number,
  ) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) {
      throw new NotFoundException('Product not found');
    }

    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: warehouseId },
    });
    if (!warehouse) {
      throw new NotFoundException('Warehouse not found');
    }

    if (locationId !== undefined) {
      const location = await this.prisma.location.findFirst({
        where: { id: locationId, warehouseId },
      });
      if (!location) {
        throw new NotFoundException('Location not found in this warehouse');
      }
    }
  }

  async findOne(id: number) {
    const movement = await this.prisma.stockMovement.findUnique({
      where: { id },
      include: {
        product: true,
        warehouse: true,
        location: true,
      },
    });

    if (!movement) {
      throw new NotFoundException('Movement not found');
    }

    return movement;
  }

  async findAll(query: QueryStockMovementDto) {
    const { productId, warehouseId, locationId } = query;

    return this.prisma.stockMovement.findMany({
      where: {
        ...(productId && { productId }),
        ...(warehouseId && { warehouseId }),
        ...(locationId && { locationId }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        product: true,
        warehouse: true,
        location: true,
      },
    });
  }

  async findDashboardMovements() {
    const [data, total] = await this.prisma.$transaction([
      this.prisma.stockMovement.findMany({
        take: 5,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          product: true,
          warehouse: true,
          location: true,
        },
      }),
      this.prisma.stockMovement.count(),
    ]);

    return { data, total };
  }
}

import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';

import { MovementDirection, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateInventoryCountDto } from './dto/create-inventory-count.dto';
import { AnomalyDetectionService } from '../anomaly-detection/anomaly-detection.service';
import type { DetectedMovement } from '../anomaly-detection/anomaly-detection.service';
import { nextMovementReference } from '../stock-movements/movement-reference.util';

@Injectable()
export class InventoryCountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly anomalyDetection: AnomalyDetectionService,
  ) {}

  private normalizeJustification(
    justification?: string | null,
  ): string | undefined {
    const trimmed = justification?.trim();
    return trimmed ? trimmed : undefined;
  }

  private assertPositiveId(id: number, label: string): void {
    if (!Number.isInteger(id) || id < 1) {
      throw new BadRequestException(`${label} must be a positive integer`);
    }
  }

  private async lockInventoryCount(
    tx: Prisma.TransactionClient,
    id: number,
  ): Promise<{ id: number; status: string }> {
    const rows = await tx.$queryRaw<Array<{ id: number; status: string }>>`
      SELECT id, status
      FROM "InventoryCount"
      WHERE id = ${id}
      FOR UPDATE
    `;

    if (rows.length === 0) {
      throw new NotFoundException('Inventory count not found');
    }

    return rows[0];
  }

  async create(dto: CreateInventoryCountDto) {
    this.assertPositiveId(dto.warehouseId, 'Warehouse ID');

    for (const line of dto.lines) {
      this.assertPositiveId(line.productId, 'Product ID');

      if (!Number.isInteger(line.countedQty) || line.countedQty < 0) {
        throw new BadRequestException(
          'Counted quantity must be a nonnegative integer',
        );
      }
    }

    const productIds = dto.lines.map((line) => line.productId);

    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'Duplicate product IDs are not allowed in inventory count lines',
      );
    }

    const [warehouse, products, stockLevels] = await Promise.all([
      this.prisma.warehouse.findUnique({
        where: { id: dto.warehouseId },
        select: { id: true },
      }),
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        select: { id: true },
      }),
      this.prisma.stockLevel.findMany({
        where: {
          warehouseId: dto.warehouseId,
          productId: { in: productIds },
        },
      }),
    ]);

    if (!warehouse) {
      throw new BadRequestException(
        `Warehouse ${dto.warehouseId} does not exist`,
      );
    }

    const existingProductIds = new Set(products.map((product) => product.id));
    const missingProductIds = productIds.filter(
      (productId) => !existingProductIds.has(productId),
    );

    if (missingProductIds.length > 0) {
      throw new BadRequestException(
        `Product(s) ${missingProductIds.join(', ')} do not exist`,
      );
    }

    const systemQtyByProductId = new Map<number, number>(
      stockLevels.map((stock): [number, number] => [
        stock.productId,
        stock.quantity,
      ]),
    );

    const lines = dto.lines.map((line) => {
      const systemQty = systemQtyByProductId.get(line.productId) ?? 0;
      const discrepancy = line.countedQty - systemQty;
      const justification = this.normalizeJustification(line.justification);

      if (discrepancy !== 0 && !justification) {
        throw new BadRequestException(
          `Justification is required for a non-zero discrepancy (product ${line.productId})`,
        );
      }

      return {
        productId: line.productId,
        systemQty,
        countedQty: line.countedQty,
        discrepancy,
        ...(justification ? { justification } : {}),
      };
    });

    return this.prisma.inventoryCount.create({
      data: {
        warehouseId: dto.warehouseId,
        lines: { create: lines },
      },
      include: { lines: true },
    });
  }
  async findAll() {
    return this.prisma.inventoryCount.findMany({
      include: {
        warehouse: true,
        lines: true,
      },

      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  async findOne(id: number) {
    this.assertPositiveId(id, 'Inventory count ID');

    const inventoryCount = await this.prisma.inventoryCount.findUnique({
      where: {
        id,
      },

      include: {
        warehouse: true,

        lines: {
          include: {
            product: true,
          },
        },
      },
    });

    if (!inventoryCount) {
      throw new NotFoundException('Inventory count not found');
    }

    return inventoryCount;
  }
  async updateLine(lineId: number, countedQty: number, justification?: string) {
    this.assertPositiveId(lineId, 'Inventory count line ID');

    if (!Number.isInteger(countedQty) || countedQty < 0) {
      throw new BadRequestException(
        'Counted quantity must be a nonnegative integer',
      );
    }

    const normalizedJustification =
      this.normalizeJustification(justification);

    return this.prisma.$transaction(async (tx) => {
      const line = await tx.inventoryCountLine.findUnique({
        where: {
          id: lineId,
        },
        include: {
          inventoryCount: true,
        },
      });

      if (!line) {
        throw new NotFoundException('Inventory count line not found');
      }

      const lockedCount = await this.lockInventoryCount(
        tx,
        line.inventoryCountId,
      );

      if (lockedCount.status !== 'DRAFT') {
        throw new BadRequestException(
          'Cannot modify lines of a validated inventory count',
        );
      }

      const freshLine = await tx.inventoryCountLine.findUnique({
        where: {
          id: lineId,
        },
      });

      if (!freshLine) {
        throw new NotFoundException('Inventory count line not found');
      }

      const discrepancy = countedQty - freshLine.systemQty;

      if (discrepancy !== 0 && !normalizedJustification) {
        throw new BadRequestException(
          'Justification is required for discrepancy',
        );
      }

      return tx.inventoryCountLine.update({
        where: {
          id: lineId,
        },
        data: {
          countedQty,
          discrepancy,
          justification: normalizedJustification ?? null,
        },
      });
    });
  }
  async validate(id: number, createdById: number) {
    this.assertPositiveId(id, 'Inventory count ID');

    if (!Number.isInteger(createdById) || createdById < 1) {
      throw new BadRequestException('Invalid user ID');
    }

    const count = await this.prisma.inventoryCount.findUnique({
      where: {
        id,
      },

      include: {
        lines: true,
      },
    });

    if (!count) {
      throw new NotFoundException('Inventory count not found');
    }

    if (count.status !== 'DRAFT') {
      throw new BadRequestException('Inventory count already validated');
    }

    const createdCorrections: DetectedMovement[] = [];

    const result = await this.prisma.$transaction(async (tx) => {
      const lockedCount = await this.lockInventoryCount(tx, id);

      if (lockedCount.status !== 'DRAFT') {
        throw new BadRequestException('Inventory count already validated');
      }

      const claim = await tx.inventoryCount.updateMany({
        where: {
          id,
          status: 'DRAFT',
        },

        data: {
          status: 'VALIDATED',
          validatedAt: new Date(),
        },
      });

      if (claim.count !== 1) {
        throw new BadRequestException('Inventory count already validated');
      }

      const freshCount = await tx.inventoryCount.findUnique({
        where: {
          id,
        },

        include: {
          lines: true,
        },
      });

      if (!freshCount) {
        throw new NotFoundException('Inventory count not found');
      }

      const justificationsByLineId = new Map<number, string>();

      for (const line of freshCount.lines) {
        if (line.discrepancy === 0) {
          continue;
        }

        const justification = this.normalizeJustification(line.justification);

        if (!justification) {
          throw new BadRequestException('Missing justification');
        }

        justificationsByLineId.set(line.id, justification);
      }

      for (const line of freshCount.lines) {
        if (line.discrepancy === 0) {
          continue;
        }

        if (line.discrepancy > 0) {
          await tx.stockLevel.upsert({
            where: {
              productId_warehouseId: {
                productId: line.productId,
                warehouseId: freshCount.warehouseId,
              },
            },

            update: {
              quantity: { increment: line.discrepancy },
            },

            create: {
              productId: line.productId,
              warehouseId: freshCount.warehouseId,
              quantity: line.discrepancy,
            },
          });
        } else {
          const amount = -line.discrepancy;

          const adjusted = await tx.stockLevel.updateMany({
            where: {
              productId: line.productId,
              warehouseId: freshCount.warehouseId,
              quantity: { gte: amount },
            },

            data: {
              quantity: { decrement: amount },
            },
          });

          if (adjusted.count !== 1) {
            throw new BadRequestException('Insufficient stock');
          }
        }

        const reference = await nextMovementReference(tx, 'CORRECTION');

        const correction = await tx.stockMovement.create({
          data: {
            type: 'CORRECTION',

            direction:
              line.discrepancy > 0
                ? MovementDirection.IN
                : MovementDirection.OUT,

            quantity: Math.abs(line.discrepancy),

            reference,

            externalReference: `Inventaire #${id}`,

            reason: justificationsByLineId.get(line.id),

            productId: line.productId,

            warehouseId: freshCount.warehouseId,

            createdById,
          },
        });

        createdCorrections.push(correction);
      }

      return tx.inventoryCount.findUnique({
        where: {
          id,
        },

        include: {
          lines: true,
        },
      });
    });

    for (const movement of createdCorrections) {
      await this.anomalyDetection.detectAndRecord(movement);
    }

    return result;
  }
}

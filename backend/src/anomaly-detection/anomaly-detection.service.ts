import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PrismaService } from '../prisma/prisma.service';

export type DetectedMovement = {
  id: number;
  type: string;
  quantity: number;
  productId: number;
  warehouseId: number;
  createdAt: Date;
};

type PredictionResponse = {
  score: number;
  threshold: number;
  is_anomaly: boolean;
  model_version: string;
};

const AI_REQUEST_TIMEOUT_MS = 5_000;

function isPredictionResponse(value: unknown): value is PredictionResponse {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.score === 'number' &&
    Number.isFinite(candidate.score) &&
    typeof candidate.threshold === 'number' &&
    Number.isFinite(candidate.threshold) &&
    candidate.threshold > 0 &&
    typeof candidate.is_anomaly === 'boolean' &&
    typeof candidate.model_version === 'string' &&
    candidate.model_version.length > 0
  );
}

@Injectable()
export class AnomalyDetectionService {
  private readonly logger = new Logger(AnomalyDetectionService.name);
  private readonly aiServiceUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.aiServiceUrl =
      this.config.get<string>('AI_SERVICE_URL') ?? 'http://localhost:8000';
  }

  async detectAndRecord(movement: DetectedMovement): Promise<void> {
    try {
      const history = await this.prisma.stockMovement.findMany({
        where: {
          productId: movement.productId,
          warehouseId: movement.warehouseId,
          createdAt: { lt: movement.createdAt },
        },
        orderBy: { createdAt: 'desc' },
        take: 500,
        select: {
          type: true,
          quantity: true,
          productId: true,
          warehouseId: true,
          createdAt: true,
        },
      });

      const controller = new AbortController();
      const timeout = setTimeout(
        () => controller.abort(),
        AI_REQUEST_TIMEOUT_MS,
      );

      try {
        const response = await fetch(`${this.aiServiceUrl}/predict`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            movement: {
              id: movement.id,
              type: movement.type,
              quantity: movement.quantity,
              product_id: String(movement.productId),
              warehouse_id: String(movement.warehouseId),
              timestamp: movement.createdAt.toISOString(),
            },
            history: [...history].reverse().map((item) => ({
              type: item.type,
              quantity: item.quantity,
              product_id: String(item.productId),
              warehouse_id: String(item.warehouseId),
              timestamp: item.createdAt.toISOString(),
            })),
          }),
        });

        if (!response.ok) {
          throw new Error(
            `AI service responded with status ${response.status}`,
          );
        }

        const payload: unknown = await response.json();
        if (!isPredictionResponse(payload)) {
          throw new Error('AI service returned an invalid prediction payload');
        }
        if (!payload.is_anomaly) {
          return;
        }

        await this.prisma.alert.upsert({
          where: { movementId: movement.id },
          create: {
            movementId: movement.id,
            score: payload.score,
            threshold: payload.threshold,
            modelVersion: payload.model_version,
            isAnomaly: true,
          },
          update: {
            score: payload.score,
            threshold: payload.threshold,
            modelVersion: payload.model_version,
            isAnomaly: true,
          },
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Anomaly detection skipped for movement ${movement.id}: ${message}`,
      );
    }
  }
}

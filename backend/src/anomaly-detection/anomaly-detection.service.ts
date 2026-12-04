import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StockMovementType as PrismaStockMovementType } from '@prisma/client';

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

type MovementHistoryRecord = {
  type: string;
  quantity: number;
  productId: number;
  warehouseId: number;
  createdAt: Date;
};

export type DetectionSkipReason =
  | 'invalid_ai_service_url'
  | 'history_lookup_failed'
  | 'request_failed'
  | 'timeout'
  | 'non_2xx'
  | 'invalid_response'
  | 'alert_write_failed'
  | 'unexpected_error';

export type DetectionOutcome =
  | {
      status: 'alert_recorded';
      score: number;
      threshold: number;
      modelVersion: string;
    }
  | {
      status: 'normal';
      score: number;
      threshold: number;
      modelVersion: string;
    }
  | {
      status: 'skipped';
      reason: DetectionSkipReason;
      detail?: string;
    };

export const AI_PREDICT_TIMEOUT_MS = 3000;
const DEFAULT_AI_SERVICE_URL = 'http://localhost:8000';

// Business-rule safety net for products with a short history. The AI model
// needs several prior movements of the same product/warehouse/type to compute a
// reliable quantity-ratio baseline. Below that threshold it returns a neutral
// ratio and cannot flag a spike, so we fall back to a simple multiplier rule.
export const FALLBACK_MIN_HISTORY = 5;
export const FALLBACK_QUANTITY_MULTIPLIER = 3;

function normalizeAiServiceUrl(value: string | undefined): string {
  const configured = value?.trim();
  return configured || DEFAULT_AI_SERVICE_URL;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function normalizeAiMovementType(type: string): string {
  if (type === PrismaStockMovementType.RETURN_CLIENT) {
    return PrismaStockMovementType.IN;
  }

  if (type === PrismaStockMovementType.RETURN_SUPPLIER) {
    return PrismaStockMovementType.OUT;
  }

  return type;
}

function parsePredictionResponse(value: unknown): PredictionResponse | null {
  if (typeof value !== 'object' || value === null) {
    return null;
  }

  const candidate = value as Record<string, unknown>;
  if (
    !isFiniteNumber(candidate.score) ||
    !isFiniteNumber(candidate.threshold) ||
    candidate.threshold <= 0 ||
    typeof candidate.is_anomaly !== 'boolean' ||
    typeof candidate.model_version !== 'string' ||
    candidate.model_version.trim().length === 0
  ) {
    return null;
  }

  return {
    score: candidate.score,
    threshold: candidate.threshold,
    is_anomaly: candidate.is_anomaly,
    model_version: candidate.model_version,
  };
}

@Injectable()
export class AnomalyDetectionService {
  private readonly logger = new Logger(AnomalyDetectionService.name);
  private readonly aiServiceUrl: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.aiServiceUrl = normalizeAiServiceUrl(
      this.config.get<string>('AI_SERVICE_URL'),
    );
  }

  async detectAndRecord(movement: DetectedMovement): Promise<DetectionOutcome> {
    try {
      return await this.detectAndRecordInternal(movement);
    } catch (error) {
      return this.skip(movement, 'unexpected_error', error);
    }
  }

  private async detectAndRecordInternal(
    movement: DetectedMovement,
  ): Promise<DetectionOutcome> {
    let history: MovementHistoryRecord[];
    try {
      history = await this.prisma.stockMovement.findMany({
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
    } catch (error) {
      return this.skip(movement, 'history_lookup_failed', error);
    }

    const predictUrl = this.buildPredictUrl();
    if (!predictUrl) {
      return this.skip(
        movement,
        'invalid_ai_service_url',
        `Configured AI_SERVICE_URL is invalid: ${this.aiServiceUrl}`,
      );
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), AI_PREDICT_TIMEOUT_MS);

    let payload: unknown = undefined;
    try {
      let response: Response;
      try {
        response = await fetch(predictUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            movement: {
              id: movement.id,
              type: normalizeAiMovementType(movement.type),
              // FastAPI v3 requires positive quantities and the model scores
              // magnitude, not the sign/direction of a correction.
              quantity: Math.abs(movement.quantity),
              product_id: String(movement.productId),
              warehouse_id: String(movement.warehouseId),
              timestamp: movement.createdAt.toISOString(),
            },
            history: [...history].reverse().map((item) => ({
              type: normalizeAiMovementType(item.type),
              quantity: Math.abs(item.quantity),
              product_id: String(item.productId),
              warehouse_id: String(item.warehouseId),
              timestamp: item.createdAt.toISOString(),
            })),
          }),
          signal: controller.signal,
        });
      } catch (error) {
        const reason = controller.signal.aborted ? 'timeout' : 'request_failed';
        return this.skip(movement, reason, error);
      }

      if (!response.ok) {
        return this.skip(
          movement,
          'non_2xx',
          `AI service responded with status ${response.status}`,
        );
      }

      try {
        payload = await response.json();
      } catch (error) {
        const reason = controller.signal.aborted
          ? 'timeout'
          : 'invalid_response';
        return this.skip(movement, reason, error);
      }
    } finally {
      clearTimeout(timeout);
    }

    const prediction = parsePredictionResponse(payload);
    if (!prediction) {
      return this.skip(
        movement,
        'invalid_response',
        'Prediction response failed runtime validation',
      );
    }

    if (!prediction.is_anomaly) {
      const fallbackRatio = this.evaluateQuantityFallback(movement, history);
      if (fallbackRatio !== null) {
        // Record the alert through the same path as a model detection: keep the
        // deployed model version and threshold, and project the observed ratio
        // onto the model score scale so the alert stays consistent (score above
        // threshold).
        return this.recordAlert(movement, {
          score: prediction.threshold * fallbackRatio,
          threshold: prediction.threshold,
          modelVersion: prediction.model_version,
        });
      }

      return {
        status: 'normal',
        score: prediction.score,
        threshold: prediction.threshold,
        modelVersion: prediction.model_version,
      };
    }

    return this.recordAlert(movement, {
      score: prediction.score,
      threshold: prediction.threshold,
      modelVersion: prediction.model_version,
    });
  }

  private async recordAlert(
    movement: DetectedMovement,
    prediction: { score: number; threshold: number; modelVersion: string },
  ): Promise<DetectionOutcome> {
    try {
      await this.prisma.alert.upsert({
        where: { movementId: movement.id },
        create: {
          movementId: movement.id,
          score: prediction.score,
          threshold: prediction.threshold,
          modelVersion: prediction.modelVersion,
          isAnomaly: true,
        },
        update: {
          score: prediction.score,
          threshold: prediction.threshold,
          modelVersion: prediction.modelVersion,
          isAnomaly: true,
        },
      });
    } catch (error) {
      return this.skip(movement, 'alert_write_failed', error);
    }

    return {
      status: 'alert_recorded',
      score: prediction.score,
      threshold: prediction.threshold,
      modelVersion: prediction.modelVersion,
    };
  }

  /**
   * Catch quantity spikes that the AI model cannot score because there is not
   * enough comparable history yet. Only applies while the same
   * product/warehouse/type has fewer than FALLBACK_MIN_HISTORY prior movements;
   * above that the AI score is authoritative.
   */
  private evaluateQuantityFallback(
    movement: DetectedMovement,
    history: MovementHistoryRecord[],
  ): number | null {
    const targetType = normalizeAiMovementType(movement.type);
    const comparableQuantities = history
      .filter((item) => normalizeAiMovementType(item.type) === targetType)
      .map((item) => Math.abs(item.quantity))
      .filter((quantity) => Number.isFinite(quantity) && quantity > 0);

    if (comparableQuantities.length >= FALLBACK_MIN_HISTORY) {
      return null;
    }

    if (comparableQuantities.length === 0) {
      return null;
    }

    const maxPriorQuantity = Math.max(...comparableQuantities);
    const currentQuantity = Math.abs(movement.quantity);
    if (
      !Number.isFinite(currentQuantity) ||
      currentQuantity <= FALLBACK_QUANTITY_MULTIPLIER * maxPriorQuantity
    ) {
      return null;
    }

    return currentQuantity / maxPriorQuantity;
  }

  private buildPredictUrl(): string | null {
    try {
      const url = new URL(this.aiServiceUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return null;
      }
      const basePath = url.pathname.replace(/\/+$/, '');
      url.pathname = `${basePath}/predict`;
      url.search = '';
      url.hash = '';
      return url.toString();
    } catch {
      return null;
    }
  }

  private skip(
    movement: DetectedMovement,
    reason: DetectionSkipReason,
    error?: unknown,
  ): DetectionOutcome {
    const detail = this.describeError(error);
    this.logger.warn(
      `Anomaly detection skipped for movement ${movement.id} [${reason}]` +
        (detail ? `: ${detail}` : ''),
    );
    return detail
      ? { status: 'skipped', reason, detail }
      : { status: 'skipped', reason };
  }

  private describeError(error?: unknown): string | undefined {
    if (error === undefined) {
      return undefined;
    }
    if (error instanceof Error && error.message) {
      return error.message;
    }
    if (typeof error === 'string' && error.length > 0) {
      return error;
    }
    return undefined;
  }
}

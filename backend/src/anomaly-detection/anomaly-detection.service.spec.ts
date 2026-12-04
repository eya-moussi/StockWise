import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';

import { PrismaService } from '../prisma/prisma.service';
import {
  AI_PREDICT_TIMEOUT_MS,
  AnomalyDetectionService,
} from './anomaly-detection.service';
import type { DetectedMovement } from './anomaly-detection.service';

describe('AnomalyDetectionService', () => {
  let service: AnomalyDetectionService;
  let prisma: {
    stockMovement: { findMany: jest.Mock };
    alert: { upsert: jest.Mock };
  };
  let fetchSpy: jest.SpiedFunction<typeof fetch>;
  let warnSpy: jest.SpyInstance;

  const movement: DetectedMovement = {
    id: 15,
    type: 'IN',
    quantity: 300,
    productId: 1,
    warehouseId: 1,
    createdAt: new Date('2026-11-25T12:00:00Z'),
  };

  const history = [
    {
      type: 'IN',
      quantity: 40,
      productId: 1,
      warehouseId: 1,
      createdAt: new Date('2026-11-24T10:00:00Z'),
    },
    {
      type: 'IN',
      quantity: 30,
      productId: 1,
      warehouseId: 1,
      createdAt: new Date('2026-11-23T10:00:00Z'),
    },
  ];

  const predictionBody = (overrides: Record<string, unknown> = {}) => ({
    score: 0.0375,
    threshold: 0.0187,
    is_anomaly: true,
    model_version: 'v3',
    ...overrides,
  });

  const jsonResponse = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });

  const readPredictionPayload = () => {
    const init = fetchSpy.mock.calls[0][1];
    if (typeof init?.body !== 'string') {
      throw new Error('Missing JSON body');
    }

    return JSON.parse(init.body) as {
      movement: { id: number; type: string; quantity: number };
      history: Array<{ type: string; quantity: number }>;
    };
  };

  const createService = async (aiServiceUrl: string) => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        AnomalyDetectionService,
        { provide: PrismaService, useValue: prisma },
        {
          provide: ConfigService,
          useValue: {
            get: jest.fn().mockReturnValue(aiServiceUrl),
          },
        },
      ],
    }).compile();

    return moduleRef.get(AnomalyDetectionService);
  };

  beforeEach(async () => {
    prisma = {
      stockMovement: {
        findMany: jest.fn().mockResolvedValue(history),
      },
      alert: {
        upsert: jest.fn().mockResolvedValue({}),
      },
    };

    service = await createService('http://ai.test');
    fetchSpy = jest.spyOn(global, 'fetch');
    warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('records an alert when the AI service flags the movement', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(predictionBody()));

    const outcome = await service.detectAndRecord(movement);

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://ai.test/predict',
      expect.objectContaining({ method: 'POST' }),
    );

    const init = fetchSpy.mock.calls[0][1];
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    if (typeof init?.body !== 'string') {
      throw new Error('Missing JSON body');
    }
    expect(JSON.parse(init.body)).toEqual({
      movement: {
        id: 15,
        type: 'IN',
        quantity: 300,
        product_id: '1',
        warehouse_id: '1',
        timestamp: '2026-11-25T12:00:00.000Z',
      },
      history: [
        {
          type: 'IN',
          quantity: 30,
          product_id: '1',
          warehouse_id: '1',
          timestamp: '2026-11-23T10:00:00.000Z',
        },
        {
          type: 'IN',
          quantity: 40,
          product_id: '1',
          warehouse_id: '1',
          timestamp: '2026-11-24T10:00:00.000Z',
        },
      ],
    });

    expect(prisma.alert.upsert).toHaveBeenCalledWith({
      where: { movementId: 15 },
      create: {
        movementId: 15,
        score: 0.0375,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
      update: {
        score: 0.0375,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
    });
    expect(outcome).toEqual({
      status: 'alert_recorded',
      score: 0.0375,
      threshold: 0.0187,
      modelVersion: 'v3',
    });
  });

  it('normalizes client returns in the FastAPI payload without mutating persisted records', async () => {
    const returnMovement: DetectedMovement = {
      id: 16,
      type: 'RETURN_CLIENT',
      quantity: 5,
      productId: 1,
      warehouseId: 1,
      createdAt: new Date('2026-11-25T12:00:00Z'),
    };
    const returnHistory = [
      {
        type: 'RETURN_CLIENT',
        quantity: 5,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-24T10:00:00Z'),
      },
      {
        type: 'RETURN_SUPPLIER',
        quantity: 2,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-23T10:00:00Z'),
      },
    ];
    prisma.stockMovement.findMany.mockResolvedValueOnce(returnHistory);
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await service.detectAndRecord(returnMovement);

    const payload = readPredictionPayload();
    expect(payload.movement).toMatchObject({ id: 16, type: 'IN' });
    expect(payload.history.map((item) => item.type)).toEqual(['OUT', 'IN']);
    expect(returnMovement.type).toBe('RETURN_CLIENT');
    expect(returnHistory.map((item) => item.type)).toEqual([
      'RETURN_CLIENT',
      'RETURN_SUPPLIER',
    ]);
  });

  it('normalizes supplier returns in the FastAPI payload without mutating persisted records', async () => {
    const returnMovement: DetectedMovement = {
      id: 17,
      type: 'RETURN_SUPPLIER',
      quantity: 3,
      productId: 1,
      warehouseId: 1,
      createdAt: new Date('2026-11-25T12:00:00Z'),
    };
    const returnHistory = [
      {
        type: 'RETURN_SUPPLIER',
        quantity: 3,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-24T10:00:00Z'),
      },
    ];
    prisma.stockMovement.findMany.mockResolvedValueOnce(returnHistory);
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await service.detectAndRecord(returnMovement);

    const payload = readPredictionPayload();
    expect(payload.movement).toMatchObject({ id: 17, type: 'OUT' });
    expect(payload.history.map((item) => item.type)).toEqual(['OUT']);
    expect(returnMovement.type).toBe('RETURN_SUPPLIER');
    expect(returnHistory.map((item) => item.type)).toEqual(['RETURN_SUPPLIER']);
  });

  it('sends negative correction quantities as positive magnitudes without mutating records', async () => {
    const correction: DetectedMovement = {
      id: 18,
      type: 'CORRECTION',
      quantity: -7,
      productId: 1,
      warehouseId: 1,
      createdAt: new Date('2026-11-25T12:00:00Z'),
    };
    const correctionHistory = [
      {
        type: 'CORRECTION',
        quantity: -3,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-24T10:00:00Z'),
      },
      {
        type: 'IN',
        quantity: 5,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-23T10:00:00Z'),
      },
    ];
    prisma.stockMovement.findMany.mockResolvedValueOnce(correctionHistory);
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await service.detectAndRecord(correction);

    const payload = readPredictionPayload();
    expect(payload.movement).toMatchObject({
      id: 18,
      type: 'CORRECTION',
      quantity: 7,
    });
    expect(payload.history.map((item) => item.quantity)).toEqual([5, 3]);
    expect(correction.quantity).toBe(-7);
    expect(correctionHistory.map((item) => item.quantity)).toEqual([-3, 5]);
  });

  it('leaves positive movement quantities unchanged in the FastAPI payload', async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await service.detectAndRecord(movement);

    const payload = readPredictionPayload();
    expect(payload.movement.quantity).toBe(300);
    expect(payload.history.map((item) => item.quantity)).toEqual([30, 40]);
  });

  it('does not record an alert when the movement is normal', async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ score: 0.001, is_anomaly: false })),
    );

    const outcome = await service.detectAndRecord({
      ...movement,
      quantity: 100,
    });

    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      status: 'normal',
      score: 0.001,
      threshold: 0.0187,
      modelVersion: 'v3',
    });
  });

  it('records a fallback alert when history is too short and quantity spikes', async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ score: 0.001, is_anomaly: false })),
    );

    const outcome = await service.detectAndRecord(movement);

    const score = 0.0187 * 7.5;
    expect(prisma.alert.upsert).toHaveBeenCalledWith({
      where: { movementId: 15 },
      create: {
        movementId: 15,
        score,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
      update: {
        score,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
    });
    expect(outcome).toEqual({
      status: 'alert_recorded',
      score,
      threshold: 0.0187,
      modelVersion: 'v3',
    });
  });

  it('does not apply the fallback once enough comparable history exists', async () => {
    prisma.stockMovement.findMany.mockResolvedValueOnce(
      [10, 10, 10, 10, 10].map((quantity, index) => ({
        type: 'IN',
        quantity,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date(`2026-11-2${index}T10:00:00Z`),
      })),
    );
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ score: 0.001, is_anomaly: false })),
    );

    const outcome = await service.detectAndRecord(movement);

    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(outcome).toEqual(
      expect.objectContaining({ status: 'normal', modelVersion: 'v3' }),
    );
  });

  it('does not apply the fallback without prior history of the same type', async () => {
    prisma.stockMovement.findMany.mockResolvedValueOnce([
      {
        type: 'OUT',
        quantity: 40,
        productId: 1,
        warehouseId: 1,
        createdAt: new Date('2026-11-24T10:00:00Z'),
      },
    ]);
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ score: 0.001, is_anomaly: false })),
    );

    const outcome = await service.detectAndRecord(movement);

    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(outcome).toEqual(
      expect.objectContaining({ status: 'normal', modelVersion: 'v3' }),
    );
  });

  it('reports a skipped request outcome when the AI service is unavailable', async () => {
    fetchSpy.mockRejectedValue(new Error('ECONNREFUSED'));

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'request_failed',
      detail: 'ECONNREFUSED',
    });
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[request_failed]'),
    );
  });

  it('reports an explicit timeout outcome and aborts the fetch', async () => {
    jest.useFakeTimers();
    fetchSpy.mockImplementation(
      (_input, init) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(new Error('aborted')),
          );
        }),
    );

    const result = service.detectAndRecord(movement);
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchSpy).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(AI_PREDICT_TIMEOUT_MS);

    await expect(result).resolves.toEqual(
      expect.objectContaining({ status: 'skipped', reason: 'timeout' }),
    );
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[timeout]'));
  });

  it('reports a timeout when response body parsing hangs', async () => {
    jest.useFakeTimers();
    fetchSpy.mockImplementation(
      (_input, init) =>
        Promise.resolve({
          ok: true,
          status: 200,
          json: () =>
            new Promise<unknown>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () =>
                reject(new Error('aborted while reading body')),
              );
            }),
        } as unknown as Response),
    );

    const result = service.detectAndRecord(movement);
    await jest.advanceTimersByTimeAsync(0);
    expect(fetchSpy).toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(AI_PREDICT_TIMEOUT_MS);

    await expect(result).resolves.toEqual(
      expect.objectContaining({ status: 'skipped', reason: 'timeout' }),
    );
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('[timeout]'));
  });

  it('reports a skipped outcome for a non-2xx response', async () => {
    fetchSpy.mockResolvedValue(new Response('unavailable', { status: 503 }));

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'non_2xx',
      detail: 'AI service responded with status 503',
    });
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
  });

  it('reports a skipped outcome for a FastAPI 422 validation response', async () => {
    fetchSpy.mockResolvedValue(
      new Response('validation error', { status: 422 }),
    );

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'non_2xx',
      detail: 'AI service responded with status 422',
    });
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
  });

  it('reports a skipped outcome for malformed JSON', async () => {
    fetchSpy.mockResolvedValue(new Response('not json'));

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual(
      expect.objectContaining({
        status: 'skipped',
        reason: 'invalid_response',
      }),
    );
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
  });

  it('reports a skipped outcome when prediction fields have invalid types', async () => {
    fetchSpy.mockResolvedValue(
      jsonResponse(
        predictionBody({
          score: 'high',
          is_anomaly: 'yes',
          model_version: '',
        }),
      ),
    );

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'invalid_response',
      detail: 'Prediction response failed runtime validation',
    });
    expect(prisma.alert.upsert).not.toHaveBeenCalled();
  });

  it('reports a distinct outcome when the Prisma alert write fails', async () => {
    fetchSpy.mockResolvedValue(jsonResponse(predictionBody()));
    prisma.alert.upsert.mockRejectedValue(new Error('DB write failed'));

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'alert_write_failed',
      detail: 'DB write failed',
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[alert_write_failed]'),
    );
  });

  it('reports a distinct outcome when history lookup fails', async () => {
    prisma.stockMovement.findMany.mockRejectedValue(
      new Error('DB read failed'),
    );

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'history_lookup_failed',
      detail: 'DB read failed',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('converts an unexpected detection error to a skipped outcome', async () => {
    const throwingPayload = {
      get score(): number {
        throw new Error('unexpected payload failure');
      },
    };
    fetchSpy.mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(throwingPayload),
    } as Response);

    const outcome = await service.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'unexpected_error',
      detail: 'unexpected payload failure',
    });
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining('[unexpected_error]'),
    );
  });

  it('normalizes a trailing slash in AI_SERVICE_URL', async () => {
    const slashService = await createService('http://ai.test/');
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await slashService.detectAndRecord(movement);

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://ai.test/predict',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('preserves a configured path prefix without duplicate slashes', async () => {
    const prefixedService = await createService('http://ai.test/api/v1/');
    fetchSpy.mockResolvedValue(
      jsonResponse(predictionBody({ is_anomaly: false })),
    );

    await prefixedService.detectAndRecord(movement);

    expect(fetchSpy).toHaveBeenCalledWith(
      'http://ai.test/api/v1/predict',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('skips without fetching when AI_SERVICE_URL is invalid', async () => {
    const invalidService = await createService('not-a-url');

    const outcome = await invalidService.detectAndRecord(movement);

    expect(outcome).toEqual({
      status: 'skipped',
      reason: 'invalid_ai_service_url',
      detail: 'Configured AI_SERVICE_URL is invalid: not-a-url',
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('updates an existing alert when the same movement is re-evaluated', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            score: 0.02,
            threshold: 0.0187,
            is_anomaly: true,
            model_version: 'v3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            score: 0.05,
            threshold: 0.0187,
            is_anomaly: true,
            model_version: 'v3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    await service.detectAndRecord(movement);
    await service.detectAndRecord(movement);

    expect(prisma.alert.upsert).toHaveBeenCalledTimes(2);
    expect(prisma.alert.upsert).toHaveBeenNthCalledWith(1, {
      where: { movementId: 15 },
      create: {
        movementId: 15,
        score: 0.02,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
      update: {
        score: 0.02,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
    });
    expect(prisma.alert.upsert).toHaveBeenNthCalledWith(2, {
      where: { movementId: 15 },
      create: {
        movementId: 15,
        score: 0.05,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
      update: {
        score: 0.05,
        threshold: 0.0187,
        modelVersion: 'v3',
        isAnomaly: true,
      },
    });
  });

  it('does not clear an existing alert when a re-evaluation is normal', async () => {
    fetchSpy
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            score: 0.02,
            threshold: 0.0187,
            is_anomaly: true,
            model_version: 'v3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            score: 0.001,
            threshold: 0.0187,
            is_anomaly: false,
            model_version: 'v3',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const stableMovement = { ...movement, quantity: 100 };

    await service.detectAndRecord(stableMovement);
    await service.detectAndRecord(stableMovement);

    expect(prisma.alert.upsert).toHaveBeenCalledTimes(1);
  });
});

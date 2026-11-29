import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { AlertStatus } from '@prisma/client';

import { QueryAlertsDto } from './query-alerts.dto';

describe('QueryAlertsDto', () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    transform: true,
    forbidNonWhitelisted: true,
  });

  const validate = (value: unknown) =>
    validationPipe.transform(value, {
      type: 'query',
      metatype: QueryAlertsDto,
      data: '',
    });

  const from = '2026-11-01T00:00:00.000Z';
  const to = '2026-11-26T00:00:00.000Z';

  it('accepts and transforms a valid date range', async () => {
    const result = await validate({
      status: AlertStatus.TO_VERIFY,
      productId: '4',
      from,
      to,
      limit: '25',
    });

    expect(result).toEqual(
      expect.objectContaining({
        status: AlertStatus.TO_VERIFY,
        productId: 4,
        from: new Date(from),
        to: new Date(to),
        limit: 25,
      }),
    );
  });

  it('accepts equal date boundaries', async () => {
    await expect(validate({ from: to, to })).resolves.toEqual(
      expect.objectContaining({
        from: new Date(to),
        to: new Date(to),
      }),
    );
  });

  it('rejects a range whose from value is later than to', async () => {
    await expect(
      validate({ from: '2026-11-27T00:00:00.000Z', to }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('accepts a from-only boundary', async () => {
    await expect(validate({ from })).resolves.toEqual(
      expect.objectContaining({ from: new Date(from) }),
    );
  });

  it('accepts a to-only boundary', async () => {
    await expect(validate({ to })).resolves.toEqual(
      expect.objectContaining({ to: new Date(to) }),
    );
  });

  it('accepts omitted date boundaries', async () => {
    await expect(
      validate({ status: AlertStatus.TO_VERIFY }),
    ).resolves.toEqual({ status: AlertStatus.TO_VERIFY });
  });

  it('rejects an invalid date value', async () => {
    await expect(validate({ from: 'not-a-date' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

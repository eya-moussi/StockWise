import { Type } from 'class-transformer';
import {
  IsDate,
  IsEnum,
  IsInt,
  IsOptional,
  Max,
  Min,
  ValidateBy,
  ValidationArguments,
} from 'class-validator';
import { AlertStatus } from '@prisma/client';

export class QueryAlertsDto {
  @IsOptional()
  @IsEnum(AlertStatus)
  status?: AlertStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  productId?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  @ValidateBy({
    name: 'alertDateRange',
    validator: {
      validate(value: unknown, args: ValidationArguments): boolean {
        const query = args.object as { to?: unknown };

        if (!(value instanceof Date) || Number.isNaN(value.getTime())) {
          return true;
        }

        if (!(query.to instanceof Date) || Number.isNaN(query.to.getTime())) {
          return true;
        }

        return value.getTime() <= query.to.getTime();
      },
      defaultMessage(): string {
        return 'from must be before or equal to to';
      },
    },
  })
  from?: Date;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  to?: Date;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

import {
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

import { MovementDirection } from './movement-direction.enum';

/** Quantity is always a positive magnitude; `direction` carries the stock effect. */
export class CreateCorrectionDto {
  @IsInt()
  @IsPositive()
  productId!: number;

  @IsInt()
  @IsPositive()
  warehouseId!: number;

  @IsInt()
  @IsPositive()
  quantity!: number;

  @IsEnum(MovementDirection)
  direction!: MovementDirection;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  externalReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

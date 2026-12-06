import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsPositive,
  MaxLength,
} from 'class-validator';

export enum ReturnType {
  RETURN_CLIENT = 'RETURN_CLIENT',
  RETURN_SUPPLIER = 'RETURN_SUPPLIER',
}

export class CreateReturnDto {
  @IsEnum(ReturnType)
  type!: ReturnType;

  @IsInt()
  @IsPositive()
  quantity!: number;

  @IsInt()
  @IsPositive()
  productId!: number;

  @IsInt()
  @IsPositive()
  warehouseId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  externalReference?: string;
}

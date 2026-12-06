import {
  ArrayNotEmpty,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Min,
  ValidateNested,
} from "class-validator";

import { Type } from "class-transformer";

class InventoryCountLineDto {
  @IsInt()
  @Min(1)
  productId!: number;

  @IsInt()
  @Min(0)
  countedQty!: number;

  @IsOptional()
  @IsString()
  justification?: string;
}

export class CreateInventoryCountDto {
  @IsInt()
  @Min(1)
  warehouseId!: number;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => InventoryCountLineDto)
  lines!: InventoryCountLineDto[];
}
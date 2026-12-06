import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export enum WarehouseType {
  PRINCIPAL = 'PRINCIPAL',
  PRODUCTION = 'PRODUCTION',
  DISTRIBUTION = 'DISTRIBUTION',
  RETOUR = 'RETOUR',
  REBUT = 'REBUT',
}

export class CreateWarehouseLocationDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class WarehouseFieldsDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsEnum(WarehouseType)
  type!: WarehouseType;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;
}

export class CreateWarehouseDto extends WarehouseFieldsDto {
  @IsOptional()
  @IsArray()
  @ArrayUnique((location: CreateWarehouseLocationDto) => location.code)
  @ValidateNested({ each: true })
  @Type(() => CreateWarehouseLocationDto)
  locations?: CreateWarehouseLocationDto[];
}

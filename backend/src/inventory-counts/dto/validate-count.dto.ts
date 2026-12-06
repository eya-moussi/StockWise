import {
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from "class-validator";

import { Type } from "class-transformer";

class JustificationDto {
  lineId!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  justification?: string;
}

export class ValidateCountDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => JustificationDto)
  lines!: JustificationDto[];
}
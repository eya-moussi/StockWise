import {
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';


export class UpdateCountLineDto {

  @IsInt()
  @Min(0)
  countedQty!: number;


  @IsOptional()
  @IsString()
  @MaxLength(500)
  justification?: string;

}
import { IsString, IsInt, Min, IsNotEmpty, MaxLength } from 'class-validator';

export class CreateProductDto {

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  reference!: string;


  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;


  @IsInt()
  @Min(0)
  minStock!: number;


  @IsInt()
  @Min(1)
  categoryId!: number;
}
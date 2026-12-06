import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class CreateLocationDto {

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
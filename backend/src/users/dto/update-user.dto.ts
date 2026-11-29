import { IsOptional, IsString, IsEmail, IsInt } from 'class-validator';

// DTO pour modifier les informations d'un utilisateur.
// Tous les champs sont facultatifs : on ne met à jour que ce qui est fourni.
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  fullName?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsInt()
  roleId?: number;
}

import {
  IsOptional,
  IsString,
  IsEmail,
  IsInt,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import {
  ERP_EMAIL_MESSAGE,
  ERP_EMAIL_PATTERN,
  PERSON_NAME_MESSAGE,
  PERSON_NAME_PATTERN,
} from '../../common/validation/patterns';

// DTO pour modifier les informations d'un utilisateur.
// Tous les champs sont facultatifs : on ne met à jour que ce qui est fourni.
export class UpdateUserDto {
  @IsOptional()
  @IsString()
  @Matches(PERSON_NAME_PATTERN, { message: PERSON_NAME_MESSAGE })
  @MaxLength(100)
  fullName?: string;

  @IsOptional()
  @IsEmail()
  @Matches(ERP_EMAIL_PATTERN, { message: ERP_EMAIL_MESSAGE })
  email?: string;

  @IsOptional()
  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'Password must contain at least one uppercase letter, one lowercase letter and one number',
  })
  password?: string;

  @IsOptional()
  @IsInt()
  roleId?: number;
}

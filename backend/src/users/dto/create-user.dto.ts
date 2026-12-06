import {
  IsEmail,
  IsInt,
  IsString,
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

// DTO pour créer un utilisateur (réservé à l'administrateur).
export class CreateUserDto {
  @IsString()
  @Matches(PERSON_NAME_PATTERN, { message: PERSON_NAME_MESSAGE })
  @MaxLength(100)
  fullName!: string;

  @IsEmail()
  @Matches(ERP_EMAIL_PATTERN, { message: ERP_EMAIL_MESSAGE })
  email!: string;

  @IsString()
  @MinLength(8)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message:
      'Password must contain at least one uppercase letter, one lowercase letter and one number',
  })
  password!: string;

  @IsInt()
  roleId!: number;
}

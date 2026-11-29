import { RoleName } from '@prisma/client';

// Format de réponse public pour un utilisateur.
// On exclut le hash du mot de passe pour ne jamais le renvoyer au client.
export class UserResponseDto {
  id!: number;
  fullName!: string;
  email!: string;
  roleId!: number;
  roleName!: RoleName;
  createdAt!: Date;
  updatedAt!: Date;
}

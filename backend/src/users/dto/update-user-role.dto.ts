import { IsIn, IsInt } from 'class-validator';

// DTO minimal pour changer le rôle d'un utilisateur.
// Seul ADMIN peut appeler cet endpoint.
export class UpdateUserRoleDto {
  @IsInt()
  roleId!: number;
}

// Liste des rôles valides côté métier.
// On garde une source unique de vérité pour éviter les valeurs fantômes.
export const VALID_ROLE_IDS = [1, 2, 3];

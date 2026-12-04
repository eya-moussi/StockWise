import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { Prisma, RoleName } from '@prisma/client';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { UserResponseDto } from './dto/user-response.dto';

// Représente un utilisateur tel que Prisma le renvoie avec son rôle inclus.
interface UserWithRole {
  id: number;
  fullName: string;
  email: string;
  roleId: number;
  createdAt: Date;
  updatedAt: Date;
  role: {
    id: number;
    name: RoleName;
  };
}

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  // Retourne la liste de tous les utilisateurs, avec leur rôle.
  // Utilisée par l'interface d'administration.
  async findAll(): Promise<UserResponseDto[]> {
    const users = await this.prisma.user.findMany({
      include: { role: true },
      orderBy: { createdAt: 'desc' },
    });

    return users.map((user) => this.toResponse(user as UserWithRole));
  }

  // Retourne un utilisateur par son identifiant.
  async findOne(id: number): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { role: true },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return this.toResponse(user);
  }

  // Retourne l'utilisateur connecté à partir de son email.
  async findByEmail(email: string): Promise<UserResponseDto> {
    const user = await this.prisma.user.findUnique({
      where: { email },
      include: { role: true },
    });

    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }

    return this.toResponse(user);
  }

  // Crée un nouvel utilisateur avec le rôle choisi (réservé à ADMIN).
  async create(dto: CreateUserDto): Promise<UserResponseDto> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Cet email est déjà utilisé');
    }

    await this.ensureRoleExists(dto.roleId);

    const passwordHash = await argon2.hash(dto.password);

    const created = await this.prisma.user.create({
      data: {
        fullName: dto.fullName,
        email: dto.email,
        passwordHash,
        roleId: dto.roleId,
      },
      include: { role: true },
    });

    return this.toResponse(created);
  }

  // Met à jour les informations d'un utilisateur (nom, email, rôle ou mot de passe).
  async update(id: number, dto: UpdateUserDto): Promise<UserResponseDto> {
    await this.ensureUserExists(id);

    // Si l'email change, on s'assure qu'il n'est pas déjà utilisé par un autre compte.
    if (dto.email) {
      const existing = await this.prisma.user.findUnique({
        where: { email: dto.email },
      });
      if (existing && existing.id !== id) {
        throw new ConflictException('Cet email est déjà utilisé');
      }
    }

    // Si un rôle est fourni, on vérifie qu'il existe bien dans la base.
    if (dto.roleId !== undefined) {
      await this.ensureRoleExists(dto.roleId);
    }

    const data: {
      fullName?: string;
      email?: string;
      roleId?: number;
      passwordHash?: string;
    } = {};

    if (dto.fullName !== undefined) {
      data.fullName = dto.fullName;
    }
    if (dto.email !== undefined) {
      data.email = dto.email;
    }
    if (dto.roleId !== undefined) {
      data.roleId = dto.roleId;
    }
    if (dto.password) {
      data.passwordHash = await argon2.hash(dto.password);
    }

    const updated = await this.prisma.user.update({
      where: { id },
      data,
      include: { role: true },
    });

    return this.toResponse(updated);
  }

  // Change le rôle d'un utilisateur : opération sensible réservée à ADMIN.
  async updateRole(
    id: number,
    dto: UpdateUserRoleDto,
  ): Promise<UserResponseDto> {
    await this.ensureUserExists(id);
    await this.ensureRoleExists(dto.roleId);

    const updated = await this.prisma.user.update({
      where: { id },
      data: { roleId: dto.roleId },
      include: { role: true },
    });

    return this.toResponse(updated);
  }

  // Supprime un utilisateur.
  async remove(id: number): Promise<void> {
    await this.ensureUserExists(id);

    try {
      await this.prisma.user.delete({ where: { id } });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2003'
      ) {
        throw new ConflictException(
          'Impossible de supprimer un utilisateur lié à des mouvements ou à des alertes',
        );
      }
      throw error;
    }
  }

  // Vérifie qu'un utilisateur existe avant toute modification.
  private async ensureUserExists(id: number): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id } });
    if (!user) {
      throw new NotFoundException('Utilisateur introuvable');
    }
  }

  // Vérifie qu'un rôle existe avant de l'attribuer.
  private async ensureRoleExists(roleId: number): Promise<void> {
    const role = await this.prisma.role.findUnique({ where: { id: roleId } });
    if (!role) {
      throw new BadRequestException('Rôle invalide');
    }
  }

  // Transforme un utilisateur Prisma en réponse publique (sans mot de passe).
  private toResponse(user: UserWithRole): UserResponseDto {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      roleId: user.roleId,
      roleName: user.role.name,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}

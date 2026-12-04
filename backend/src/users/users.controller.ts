import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  ParseIntPipe,
  UseGuards,
  Request,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiTags,
  ApiOperation,
  ApiParam,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guards';
import { Roles } from '../auth/decorators/roles.decorators';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateUserRoleDto } from './dto/update-user-role.dto';
import { RoleName } from '@prisma/client';

// Payload typé du JWT pour éviter les accès dynamiques non contrôlés.
interface JwtPayload {
  sub: number;
  email: string;
  role: RoleName;
}

interface AuthenticatedRequest {
  user: JwtPayload;
}

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  // Liste tous les utilisateurs : réservé à l'administrateur.
  @Get()
  @ApiOperation({ summary: 'Lister tous les utilisateurs (ADMIN)' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  findAll() {
    return this.usersService.findAll();
  }

  // Profil de l'utilisateur connecté.
  // Tout utilisateur authentifié peut consulter son propre profil.
  @Get('me')
  @ApiOperation({ summary: "Profil de l'utilisateur connecté" })
  @UseGuards(JwtAuthGuard)
  findMe(@Request() req: AuthenticatedRequest) {
    return this.usersService.findByEmail(req.user.email);
  }

  // Création d'un utilisateur : réservée à l'administrateur.
  @Post()
  @ApiOperation({ summary: 'Créer un utilisateur (ADMIN)' })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  create(@Body() dto: CreateUserDto) {
    return this.usersService.create(dto);
  }

  // Détail d'un utilisateur : réservé à l'administrateur.
  @Get(':id')
  @ApiOperation({ summary: "Détail d'un utilisateur (ADMIN)" })
  @ApiParam({ name: 'id', type: Number })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  findOne(@Param('id', ParseIntPipe) id: number) {
    return this.usersService.findOne(id);
  }

  // Mise à jour d'un utilisateur : réservée à l'administrateur.
  @Patch(':id')
  @ApiOperation({ summary: "Modifier un utilisateur (ADMIN)" })
  @ApiParam({ name: 'id', type: Number })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserDto,
  ) {
    return this.usersService.update(id, dto);
  }

  // Changement de rôle : opération critique, ADMIN uniquement.
  @Patch(':id/role')
  @ApiOperation({ summary: "Changer le rôle d'un utilisateur (ADMIN)" })
  @ApiParam({ name: 'id', type: Number })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  updateRole(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateUserRoleDto,
  ) {
    return this.usersService.updateRole(id, dto);
  }

  // Suppression d'un utilisateur : réservée à l'administrateur.
  @Delete(':id')
  @ApiOperation({ summary: "Supprimer un utilisateur (ADMIN)" })
  @ApiParam({ name: 'id', type: Number })
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('ADMIN')
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.usersService.remove(id);
    return { message: 'Utilisateur supprimé' };
  }
}

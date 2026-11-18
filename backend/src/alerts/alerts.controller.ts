import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AlertsService } from './alerts.service';

@ApiTags('Alerts')
@ApiBearerAuth()
@Controller('alerts')
export class AlertsController {
  constructor(private readonly alertsService: AlertsService) {}

  // Point d'entrée unique pour les alertes du tableau de bord.
  // Tout utilisateur authentifié peut consulter les alertes ; le backend
  // vérifie déjà le JWT via JwtAuthGuard.
  @Get()
  @ApiOperation({ summary: 'Lister les alertes et les mouvements récents' })
  @UseGuards(JwtAuthGuard)
  findAll() {
    return this.alertsService.findAll();
  }
}

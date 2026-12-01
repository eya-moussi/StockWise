import { Module } from '@nestjs/common';

import { PrismaModule } from '../prisma/prisma.module';
import { StockLevelsModule } from '../stock-levels/stock-levels.module';
import { StockMovementsModule } from '../stock-movements/stock-movements.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [PrismaModule, StockLevelsModule, StockMovementsModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}

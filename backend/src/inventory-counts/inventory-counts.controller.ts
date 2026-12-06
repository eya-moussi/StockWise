import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth } from '@nestjs/swagger';
import { UpdateCountLineDto } from './dto/update-count-line.dto';
import { InventoryCountsService } from './inventory-counts.service';
import { UseGuards } from '@nestjs/common';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guards';
import { Roles } from '../auth/decorators/roles.decorators';
import { CreateInventoryCountDto } from './dto/create-inventory-count.dto';

type AuthenticatedRequest = {
  user: {
    userId: string | number;
  };
};


@ApiBearerAuth('access-token')
@Controller('inventory-counts')
@UseGuards(
  JwtAuthGuard,
  RolesGuard,
)
export class InventoryCountsController {

  constructor(
    private readonly inventoryCountsService: InventoryCountsService,
  ) {}


  @Post()
  @Roles('ADMIN', 'STOCK_MANAGER')
  create(
    @Body() dto: CreateInventoryCountDto,
  ) {
    return this.inventoryCountsService.create(dto);
  }


  @Get()
  @Roles('ADMIN', 'STOCK_MANAGER')
  findAll() {
    return this.inventoryCountsService.findAll();
  }


  @Get(':id')
  @Roles('ADMIN', 'STOCK_MANAGER')
  findOne(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.inventoryCountsService.findOne(Number(id));
  }
 @Patch('line/:lineId')
 @Roles('ADMIN', 'STOCK_MANAGER')
updateLine(
  @Param('lineId', ParseIntPipe) lineId: number,
  @Body() dto: UpdateCountLineDto,
) {
 return this.inventoryCountsService.updateLine(
  Number(lineId),
  dto.countedQty,
  dto.justification,
);
}
@Patch(':id/validate')
@Roles(
  'ADMIN',
  'STOCK_MANAGER',
)
validate(
  @Param('id', ParseIntPipe) id: number,
  @Req() request: AuthenticatedRequest,
) {
  return this.inventoryCountsService.validate(
    Number(id),
    Number(request.user.userId),
  );
}

}
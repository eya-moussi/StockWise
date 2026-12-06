import { PartialType } from '@nestjs/mapped-types';
import { WarehouseFieldsDto } from './create-warehouse.dto';

export class UpdateWarehouseDto extends PartialType(WarehouseFieldsDto) {}

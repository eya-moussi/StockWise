import { StockMovementType } from '@prisma/client';

export interface DashboardTotalsDto {
  products: number;
  categories: number;
  warehouses: number;
  movements: number;
  stockQuantity: number;
}

export interface DashboardMovementCountsDto {
  IN: number;
  OUT: number;
  TRANSFER: number;
  RETURN_CLIENT: number;
  RETURN_SUPPLIER: number;
  CORRECTION: number;
}

export interface DashboardRecentMovementDto {
  id: number;
  type: StockMovementType;
  quantity: number;
  createdAt: Date;
  product: {
    id: number;
    name: string;
  };
  warehouse: {
    id: number;
    name: string;
  };
}

export interface DashboardResponseDto {
  totals: DashboardTotalsDto;
  lowStockCount: number;
  movementsByType: DashboardMovementCountsDto;
  recentMovements: DashboardRecentMovementDto[];
}

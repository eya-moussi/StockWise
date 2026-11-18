import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AlertsResponseDto } from './dto/alerts-response.dto';

@Injectable()
export class AlertsService {
  constructor(private prisma: PrismaService) {}

  // Récupère les alertes métier : stock bas + mouvements récents.
  // Accessible à tous les rôles authentifiés : tout le monde doit pouvoir
  // anticiper les ruptures de stock.
  async findAll(): Promise<AlertsResponseDto> {
    const [lowStock, recentMovements] = await Promise.all([
      this.findLowStockAlerts(),
      this.findRecentMovements(),
    ]);

    return { lowStock, recentMovements };
  }

  // Détecte les lignes de stock dont la quantité est strictement inférieure
  // au seuil minimum défini sur le produit.
  private async findLowStockAlerts() {
    const stockLevels = await this.prisma.stockLevel.findMany({
      include: {
        product: true,
        warehouse: true,
      },
      orderBy: {
        quantity: 'asc',
      },
    });

    return stockLevels
      .filter((level) => level.quantity < level.product.minStock)
      .map((level) => ({
        productId: level.productId,
        productName: level.product.name,
        productReference: level.product.reference,
        warehouseId: level.warehouseId,
        warehouseName: level.warehouse.name,
        currentQuantity: level.quantity,
        minStock: level.product.minStock,
        missingQuantity: level.product.minStock - level.quantity,
      }));
  }

  // Récupère les 10 derniers mouvements de stock pour afficher l'activité.
  private async findRecentMovements() {
    const movements = await this.prisma.stockMovement.findMany({
      take: 10,
      orderBy: {
        createdAt: 'desc',
      },
      include: {
        product: true,
        warehouse: true,
      },
    });

    return movements.map((movement) => ({
      id: movement.id,
      type: movement.type,
      quantity: movement.quantity,
      productName: movement.product.name,
      warehouseName: movement.warehouse.name,
      createdAt: movement.createdAt,
    }));
  }
}

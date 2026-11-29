// Alerte de stock bas : un produit dont la quantité disponible est inférieure au seuil.
export interface LowStockAlert {
  productId: number;
  productName: string;
  productReference: string;
  warehouseId: number;
  warehouseName: string;
  currentQuantity: number;
  minStock: number;
  missingQuantity: number;
}

// Mouvement récent affiché dans le tableau de bord et les alertes.
export interface RecentMovement {
  id: number;
  type: string;
  quantity: number;
  productName: string;
  warehouseName: string;
  createdAt: Date;
}

// Réponse complète de l'endpoint /alerts.
export interface AlertsResponseDto {
  lowStock: LowStockAlert[];
  recentMovements: RecentMovement[];
}

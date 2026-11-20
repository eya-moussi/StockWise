import api from "@/lib/api";

// Alerte de stock bas renvoyée par le backend.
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

// Mouvement de stock récent renvoyé par le backend.
export interface RecentMovement {
  id: number;
  type: string;
  quantity: number;
  productName: string;
  warehouseName: string;
  createdAt: string;
}

// Réponse complète de l'endpoint /alerts.
export interface AlertsResponse {
  lowStock: LowStockAlert[];
  recentMovements: RecentMovement[];
}

// Service de récupération des alertes.
export const alertsService = {
  getAll: async (): Promise<AlertsResponse> => {
    const response = await api.get<AlertsResponse>("/alerts");
    return response.data;
  },
};

// Libellés lisibles pour les types de mouvements.
export const movementLabels: Record<string, string> = {
  IN: "Entrée",
  OUT: "Sortie",
  TRANSFER: "Transfert",
  RETURN_CLIENT: "Retour client",
  RETURN_SUPPLIER: "Retour fournisseur",
  CORRECTION: "Correction",
};

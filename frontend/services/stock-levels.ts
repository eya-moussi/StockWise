import api from "@/lib/api";

export interface StockLevel {
  id: number;
  productId: number;
  warehouseId: number;
  quantity: number;
  product: {
    id: number;
    name: string;
    reference: string;
  };
  warehouse: {
    id: number;
    name: string;
  };
}

export const stockLevelsService = {
  getAll: async (): Promise<StockLevel[]> => {
    const response = await api.get<StockLevel[]>("/stock-levels");
    return response.data;
  },
};

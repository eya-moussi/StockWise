import api from "@/lib/api";

type InventoryCountPayload = Record<string, unknown>;

export async function getInventoryCounts() {
  const response = await api.get("/inventory-counts");
  return response.data;
}

export async function getInventoryCount(id: number) {
  const response = await api.get(`/inventory-counts/${id}`);
  return response.data;
}

export async function createInventoryCount(data: InventoryCountPayload) {
  const response = await api.post("/inventory-counts", data);
  return response.data;
}

export async function updateCountLine(
  lineId: number,
  data: InventoryCountPayload,
) {
  const response = await api.patch(`/inventory-counts/line/${lineId}`, data);
  return response.data;
}

export async function validateInventoryCount(id: number) {
  const response = await api.patch(`/inventory-counts/${id}/validate`);
  return response.data;
}

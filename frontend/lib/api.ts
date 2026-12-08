
import axios from "axios";

function resolveApiBaseUrl(): string {
  const configured =
    process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3001/api/v1";

  if (typeof window === "undefined") {
    return configured;
  }

  try {
    const url = new URL(configured);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
      url.hostname = window.location.hostname;
      return url.toString().replace(/\/$/, "");
    }
  } catch {
    return configured;
  }

  return configured;
}

const api = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: {
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const token = localStorage.getItem("token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      console.log("401 Unauthorized:", error.response.data);
    }
    return Promise.reject(error);
  },
);

export default api;

type ApiData = Record<string, unknown>;

export async function getInventoryCounts() {
  const response = await api.get("/inventory-counts");
  return response.data;
}

export async function getInventoryCount(id: number) {
  const response = await api.get(`/inventory-counts/${id}`);
  return response.data;
}

export async function createInventoryCount(data: ApiData) {
  const response = await api.post("/inventory-counts", data);
  return response.data;
}

export async function updateCountLine(lineId: number, data: ApiData) {
  const response = await api.patch(`/inventory-counts/line/${lineId}`, data);
  return response.data;
}

export async function validateInventoryCount(id: number) {
  const response = await api.patch(`/inventory-counts/${id}/validate`);
  return response.data;
}

export async function getDashboardProducts() {
  const response = await api.get("/products", {
    params: { page: 1, limit: 1000 },
  });
  return response.data;
}

export async function getDashboardCategories() {
  const response = await api.get("/product-categories");
  return response.data;
}

export async function getDashboardWarehouses() {
  const response = await api.get("/warehouses");
  return response.data;
}

export async function getDashboardMovements() {
  const response = await api.get("/stock-movements");
  return response.data;
}

export async function getDashboardStockLevels() {
  const response = await api.get("/stock-levels");
  return response.data;
}

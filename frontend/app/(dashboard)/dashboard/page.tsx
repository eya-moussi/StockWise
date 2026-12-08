"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";

import {
  getDashboardProducts,
  getDashboardWarehouses,
  getDashboardMovements,
  getDashboardStockLevels,
} from "@/lib/api";
import { getMovementLabel } from "@/lib/movement-labels";
import {
  getServerUserRoleSnapshot,
  getUserRoleSnapshot,
  subscribeToAuthChanges,
} from "@/lib/auth";
import { alertsService } from "@/services/alerts";
import DashboardCharts from "@/components/dashboard/DashboardCharts";

interface ProductRecord {
  id: number;
  name: string;
  reference: string;
  minStock: number;
}

interface ProductResponse {
  data: ProductRecord[];
  total: number;
}

interface StockMovement {
  id: number;
  type: string;
  direction?: string;
  quantity: number;
  createdAt: string;
  product?: {
    name?: string;
  };
  warehouse?: {
    name?: string;
  };
}

interface DashboardStockLevel {
  productId: number;
  quantity: number;
  warehouse: {
    id: number;
    name: string;
  };
}

interface DashboardStats {
  products: number;
  movements: number;
}

interface WarehouseStock {
  id: number;
  name: string;
  quantity: number;
}

interface LowStockProduct {
  id: number;
  name: string;
  reference: string;
  quantity: number;
  minStock: number;
  warehouses: string[];
}

function formatDate(date: string): string {
  const parsedDate = new Date(date);

  if (Number.isNaN(parsedDate.getTime())) {
    return "Date inconnue";
  }

  return parsedDate.toLocaleString("fr-FR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function getMovementSign(movement: StockMovement): {
  sign: string;
  tone: string;
} {
  const isIn =
    movement.direction === "IN" ||
    movement.type === "IN" ||
    movement.type === "RETURN_CLIENT";
  const isOut =
    movement.direction === "OUT" ||
    movement.type === "OUT" ||
    movement.type === "RETURN_SUPPLIER";

  if (isIn) {
    return { sign: "+", tone: "text-green-700" };
  }

  if (isOut) {
    return { sign: "−", tone: "text-red-700" };
  }

  return { sign: "", tone: "text-[#5f6b76]" };
}

export default function DashboardPage() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [stockByWarehouse, setStockByWarehouse] = useState<WarehouseStock[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<LowStockProduct[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const role = useSyncExternalStore(
    subscribeToAuthChanges,
    getUserRoleSnapshot,
    getServerUserRoleSnapshot
  );
  const canViewAlerts = role === "ADMIN" || role === "STOCK_MANAGER";

  const { data: toVerifyAlerts = [], isLoading: alertsLoading } = useQuery({
    queryKey: ["alerts", "to-verify-count"],
    queryFn: () => alertsService.getAll({ status: "TO_VERIFY" }),
    enabled: canViewAlerts,
    refetchInterval: 30000,
  });

  useEffect(() => {
    let active = true;

    async function loadDashboard() {
      try {
        setLoading(true);
        setError(null);

        const [
          productsResponse,
          warehousesResponse,
          movementsResponse,
          stockLevelsResponse,
        ] = await Promise.all([
          getDashboardProducts(),
          getDashboardWarehouses(),
          getDashboardMovements(),
          getDashboardStockLevels(),
        ]);

        if (!active) return;

        const productsData = productsResponse as ProductResponse;
        const products = Array.isArray(productsData.data)
          ? productsData.data
          : [];
        const productsTotal = productsData.total ?? 0;

        const warehouses = Array.isArray(warehousesResponse)
          ? warehousesResponse
          : [];

        const movementsData = Array.isArray(movementsResponse)
          ? movementsResponse
          : [];

        const stockLevels: DashboardStockLevel[] = Array.isArray(
          stockLevelsResponse
        )
          ? stockLevelsResponse
          : [];

        const warehouseTotals = new Map<number, WarehouseStock>();

        // Initialize every warehouse, including warehouses with zero stock.
        warehouses.forEach((warehouse: { id: number; name: string }) => {
          warehouseTotals.set(warehouse.id, {
            id: warehouse.id,
            name: warehouse.name,
            quantity: 0,
          });
        });

        const productTotals = new Map<
          number,
          { quantity: number; warehouses: Set<string> }
        >();

        products.forEach((product) => {
          productTotals.set(product.id, { quantity: 0, warehouses: new Set() });
        });

        // Sum stock quantities for each warehouse and each product.
        stockLevels.forEach((level) => {
          const warehouse = warehouseTotals.get(level.warehouse.id);

          if (warehouse) {
            warehouse.quantity += Number(level.quantity) || 0;
          }

          const product = productTotals.get(level.productId);

          if (product) {
            product.quantity += Number(level.quantity) || 0;
            product.warehouses.add(level.warehouse.name);
          }
        });

        const lowStock = products
          .map((product) => {
            const total = productTotals.get(product.id);
            const minStock = Number(product.minStock) || 0;

            return {
              id: product.id,
              name: product.name,
              reference: product.reference,
              quantity: total?.quantity ?? 0,
              minStock,
              warehouses: Array.from(total?.warehouses ?? []),
            };
          })
          .filter((product) => product.quantity < product.minStock)
          .sort(
            (first, second) =>
              first.quantity - first.minStock - (second.quantity - second.minStock)
          );

        setStats({
          products: productsTotal,
          movements: movementsData.length,
        });

        setMovements(movementsData);
        setStockByWarehouse(Array.from(warehouseTotals.values()));
        setLowStockProducts(lowStock);
      } catch (err) {
        console.error("Erreur chargement dashboard :", err);

        if (active) {
          setError(
            "Impossible de récupérer les données. Vérifiez la connexion au backend et votre authentification."
          );
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    void loadDashboard();

    return () => {
      active = false;
    };
  }, [refreshKey]);

  const summaryCards = [
    {
      title: "Total des produits",
      value: stats?.products,
      description: "Produits enregistrés",
    },
    {
      title: "Mouvements",
      value: stats?.movements,
      description: "Entrées et sorties",
    },
  ];

  const recentMovements = movements.slice(0, 5);

  return (
    <div className="space-y-8">
      {/* En-tête */}
      <section>
        <h1 className="text-2xl font-bold text-[#17212b]">
          Vue d&apos;ensemble
        </h1>

        <p className="mt-2 text-sm text-[#5f6b76]">
          Retrouvez ici les principales informations de votre gestion de stock.
        </p>
      </section>

      {/* Erreur */}
      {error && (
        <section className="rounded-xl border border-red-200 bg-red-50 p-4">
          <p className="text-sm text-red-700">{error}</p>

          <button
            onClick={() => setRefreshKey((previous) => previous + 1)}
            className="mt-3 flex items-center gap-2 text-sm font-medium text-red-700 hover:underline"
          >
            <RefreshCw size={15} aria-hidden="true" />
            Réessayer
          </button>
        </section>
      )}

      {!error && (
        <>
          {/* Alertes et produits sous le stock minimum */}
          <section className="grid gap-6 lg:grid-cols-2">
            {canViewAlerts && (
              <div className="flex flex-col rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm">
                <h2 className="font-semibold text-[#17212b]">
                  Alertes à vérifier
                </h2>

                <p className="mt-4 text-3xl font-bold text-[#17212b]">
                  {alertsLoading ? (
                    <span
                      className="block h-9 w-16 rounded bg-[#eef0f7] motion-safe:animate-pulse"
                      aria-label="Chargement"
                    />
                  ) : (
                    toVerifyAlerts.length
                  )}
                </p>

                <p className="mt-2 text-sm text-[#5f6b76]">
                  Mouvements détectés comme anormaux et en attente de
                  vérification.
                </p>

                <Link
                  href="/alerts?status=TO_VERIFY"
                  className="mt-auto inline-flex w-fit items-center rounded-xl bg-[#1f5f5b] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#5b4de0]"
                >
                  Voir les alertes
                </Link>
              </div>
            )}

            <div
              className={`rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm ${
                canViewAlerts ? "" : "lg:col-span-2"
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold text-[#17212b]">
                  Produits sous le stock minimum
                </h2>

                {!loading && lowStockProducts.length > 0 && (
                  <span className="inline-flex min-w-6 items-center justify-center rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
                    {lowStockProducts.length}
                  </span>
                )}
              </div>

              {loading ? (
                <div className="mt-4 space-y-3">
                  {[0, 1, 2].map((index) => (
                    <div
                      key={index}
                      className="h-12 rounded-xl bg-[#f6f7f8] motion-safe:animate-pulse"
                    />
                  ))}
                </div>
              ) : lowStockProducts.length === 0 ? (
                <p className="mt-4 text-sm text-[#7b8792]">
                  Aucun produit sous le stock minimum.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-[#e6e8eb]">
                  {lowStockProducts.map((product) => (
                    <li key={product.id}>
                      <Link
                        href="/products"
                        className="flex flex-wrap items-center justify-between gap-3 py-3 hover:bg-[#fafaff]"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#17212b]">
                            {product.name}
                          </p>
                          <p className="mt-1 text-xs text-[#7b8792]">
                            {product.warehouses.length > 0
                              ? product.warehouses.join(", ")
                              : "Aucun entrepôt"}
                          </p>
                        </div>

                        <p className="text-sm font-semibold text-red-700">
                          {product.quantity} / {product.minStock}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          {/* Tuiles */}
          <section className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {summaryCards.map((card) => (
              <div
                key={card.title}
                className="rounded-2xl border border-[#e6e8eb] bg-white p-5 shadow-sm"
              >
                <p className="text-sm font-medium text-[#5f6b76]">
                  {card.title}
                </p>

                <p className="mt-5 text-3xl font-bold text-[#17212b]">
                  {loading ? (
                    <span
                      className="block h-9 w-16 rounded bg-[#eef0f7] motion-safe:animate-pulse"
                      aria-label="Chargement"
                    />
                  ) : stats ? (
                    card.value
                  ) : (
                    "—"
                  )}
                </p>

                <p className="mt-2 text-xs text-[#7b8792]">
                  {card.description}
                </p>
              </div>
            ))}
          </section>

          {/* Graphiques */}
          <DashboardCharts
            stockByWarehouse={stockByWarehouse}
            movements={movements}
            loading={loading}
          />

          {/* Mouvements récents */}
          <section className="rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-[#17212b]">
                  Mouvements récents
                </h2>
                <p className="mt-1 text-sm text-[#5f6b76]">
                  Les cinq derniers mouvements enregistrés.
                </p>
              </div>

              <button
                onClick={() => setRefreshKey((previous) => previous + 1)}
                disabled={loading}
                title="Actualiser les données"
                aria-label="Actualiser les données"
                className="rounded-xl p-2 text-[#1f5f5b] transition-colors hover:bg-[#edf5f4] disabled:opacity-50"
              >
                <RefreshCw
                  size={19}
                  aria-hidden="true"
                  className={loading ? "motion-safe:animate-spin" : ""}
                />
              </button>
            </div>

            <div className="mt-6">
              {loading ? (
                <div className="space-y-3">
                  {[0, 1, 2, 3, 4].map((index) => (
                    <div
                      key={index}
                      className="h-14 rounded-xl bg-[#f6f7f8] motion-safe:animate-pulse"
                    />
                  ))}
                </div>
              ) : recentMovements.length === 0 ? (
                <div className="flex min-h-40 items-center justify-center rounded-xl border border-dashed border-[#e6e8eb] bg-[#fafaff]">
                  <p className="text-sm text-[#7b8792]">
                    Aucun mouvement de stock enregistré.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#e6e8eb]">
                  {recentMovements.map((movement) => {
                    const { sign, tone } = getMovementSign(movement);

                    return (
                      <Link
                        key={movement.id}
                        href={`/stock-movements/${movement.id}`}
                        className="flex flex-wrap items-center justify-between gap-3 py-4 hover:bg-[#fafaff]"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#17212b]">
                            {movement.product?.name ??
                              `Produit #${movement.id}`}
                          </p>

                          <p className="mt-1 text-xs text-[#7b8792]">
                            {movement.warehouse?.name ??
                              "Entrepôt non renseigné"}
                            {" · "}
                            {formatDate(movement.createdAt)}
                          </p>
                        </div>

                        <p className={`text-sm font-semibold ${tone}`}>
                          {sign}
                          {movement.quantity} · {getMovementLabel(movement.type)}
                        </p>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

"use client";

import { useQueries } from "@tanstack/react-query";
import {
  Package,
  Tags,
  Warehouse,
  ArrowLeftRight,
  TrendingUp,
  Loader2,
  AlertTriangle,
} from "lucide-react";

import { productsService } from "@/services/products";
import { categoriesService } from "@/services/categories";
import { warehousesService } from "@/services/warehouses";
import { stockMovementsService } from "@/services/stock-movements";
import { alertsService, movementLabels } from "@/services/alerts";

// Configuration des cartes de synthèse affichées en haut du dashboard.
const summaryCards = [
  {
    key: "products",
    title: "Total des produits",
    description: "Produits enregistrés",
    icon: Package,
  },
  {
    key: "categories",
    title: "Catégories",
    description: "Catégories disponibles",
    icon: Tags,
  },
  {
    key: "warehouses",
    title: "Entrepôts",
    description: "Entrepôts enregistrés",
    icon: Warehouse,
  },
  {
    key: "movements",
    title: "Mouvements",
    description: "Entrées et sorties",
    icon: ArrowLeftRight,
  },
] as const;

const movementStyle: Record<string, string> = {
  IN: "bg-green-100 text-green-700",
  OUT: "bg-red-100 text-red-700",
  TRANSFER: "bg-blue-100 text-blue-700",
  RETURN_CLIENT: "bg-emerald-100 text-emerald-700",
  RETURN_SUPPLIER: "bg-orange-100 text-orange-700",
  CORRECTION: "bg-purple-100 text-purple-700",
};

export default function DashboardPage() {
  // On charge toutes les données nécessaires en parallèle via useQueries.
  const [
    productsQuery,
    categoriesQuery,
    warehousesQuery,
    movementsQuery,
    alertsQuery,
  ] = useQueries({
    queries: [
      {
        queryKey: ["dashboard", "products-count"],
        queryFn: () => productsService.getAll({ limit: 1 }),
      },
      {
        queryKey: ["dashboard", "categories"],
        queryFn: () => categoriesService.getAll(),
      },
      {
        queryKey: ["dashboard", "warehouses"],
        queryFn: () => warehousesService.getAll(),
      },
      {
        queryKey: ["dashboard", "movements"],
        queryFn: () => stockMovementsService.getAll(),
      },
      {
        queryKey: ["dashboard", "alerts"],
        queryFn: () => alertsService.getAll(),
      },
    ],
  });

  const values: Record<string, string> = {
    products: String(productsQuery.data?.total ?? "—"),
    categories: String(categoriesQuery.data?.length ?? "—"),
    warehouses: String(warehousesQuery.data?.length ?? "—"),
    movements: String(movementsQuery.data?.length ?? "—"),
  };

  const isLoading =
    productsQuery.isLoading ||
    categoriesQuery.isLoading ||
    warehousesQuery.isLoading ||
    movementsQuery.isLoading;

  const lowStock = alertsQuery.data?.lowStock ?? [];
  const recentMovements = alertsQuery.data?.recentMovements ?? [];

  return (
    <div className="space-y-8">
      {/* Welcome section */}
      <section>
        <h1 className="text-2xl font-bold text-[#0f1535]">
          Vue d&apos;ensemble
        </h1>

        <p className="mt-2 text-sm text-[#6b7194]">
          Retrouvez ici les principales informations de votre gestion de stock.
        </p>
      </section>

      {/* Summary cards */}
      <section className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => {
          const Icon = card.icon;

          return (
            <div
              key={card.key}
              className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-[#6b7194]">
                  {card.title}
                </p>

                <div className="rounded-xl bg-[#eeedfc] p-3 text-[#6d5ef0]">
                  <Icon size={21} />
                </div>
              </div>

              <p className="mt-5 text-3xl font-bold text-[#0f1535]">
                {isLoading ? (
                  <Loader2 className="animate-spin text-[#6b7194]" size={24} />
                ) : (
                  values[card.key]
                )}
              </p>

              <p className="mt-2 text-xs text-[#9a9db5]">
                {card.description}
              </p>
            </div>
          );
        })}
      </section>

      {/* Activity section */}
      <section className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="rounded-xl bg-[#eeedfc] p-3 text-[#6d5ef0]">
            <TrendingUp size={22} />
          </div>

          <div>
            <h2 className="font-semibold text-[#0f1535]">
              Activité du stock
            </h2>

            <p className="mt-1 text-sm text-[#6b7194]">
              Alertes de stock bas et mouvements récents.
            </p>
          </div>
        </div>

        {alertsQuery.isLoading ? (
          <div className="flex items-center justify-center rounded-xl border border-dashed border-[#e9ebf5] bg-[#fafaff] py-12 text-sm text-[#6b7194]">
            <Loader2 className="mr-2 animate-spin" size={18} />
            Chargement de l&apos;activité...
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Alertes stock bas */}
            <div>
              <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#0f1535]">
                <AlertTriangle size={16} className="text-red-600" />
                Stock bas ({lowStock.length})
              </h3>

              {lowStock.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#e9ebf5] bg-[#fafaff] py-6 text-center text-sm text-[#9a9db5]">
                  Aucune alerte de stock bas.
                </p>
              ) : (
                <div className="space-y-2">
                  {lowStock.slice(0, 5).map((alert) => (
                    <div
                      key={`${alert.productId}-${alert.warehouseId}`}
                      className="flex items-center justify-between rounded-xl border border-[#f2f3f9] p-3 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[#0f1535]">
                          {alert.productName}
                        </p>
                        <p className="text-xs text-[#9a9db5]">
                          {alert.warehouseName}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="font-semibold text-red-600">
                          {alert.currentQuantity} / {alert.minStock}
                        </p>
                        <p className="text-xs text-[#9a9db5]">
                          -{alert.missingQuantity}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Mouvements récents */}
            <div>
              <h3 className="mb-3 text-sm font-semibold text-[#0f1535]">
                Derniers mouvements
              </h3>

              {recentMovements.length === 0 ? (
                <p className="rounded-xl border border-dashed border-[#e9ebf5] bg-[#fafaff] py-6 text-center text-sm text-[#9a9db5]">
                  Aucun mouvement récent.
                </p>
              ) : (
                <div className="space-y-2">
                  {recentMovements.slice(0, 5).map((movement) => {
                    const style =
                      movementStyle[movement.type] ??
                      "bg-gray-100 text-gray-700";

                    return (
                      <div
                        key={movement.id}
                        className="flex items-center justify-between rounded-xl border border-[#f2f3f9] p-3 text-sm"
                      >
                        <div>
                          <p className="font-medium text-[#0f1535]">
                            {movement.productName}
                          </p>
                          <p className="text-xs text-[#9a9db5]">
                            {movement.warehouseName}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs font-medium ${style}`}
                          >
                            {movementLabels[movement.type] ?? movement.type}
                          </span>
                          <span className="font-semibold text-[#0f1535]">
                            {movement.quantity > 0 ? "+" : ""}
                            {movement.quantity}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

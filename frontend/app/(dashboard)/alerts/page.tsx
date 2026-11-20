"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  AlertTriangle,
  ArrowLeftRight,
  Loader2,
} from "lucide-react";

import { alertsService, movementLabels } from "@/services/alerts";

// Couleur associée à chaque type de mouvement pour le tableau.
const movementStyle: Record<string, string> = {
  IN: "bg-green-100 text-green-700",
  OUT: "bg-red-100 text-red-700",
  TRANSFER: "bg-blue-100 text-blue-700",
  RETURN_CLIENT: "bg-emerald-100 text-emerald-700",
  RETURN_SUPPLIER: "bg-orange-100 text-orange-700",
  CORRECTION: "bg-purple-100 text-purple-700",
};

export default function AlertsPage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["alerts"],
    queryFn: alertsService.getAll,
  });

  const lowStock = data?.lowStock ?? [];
  const movements = data?.recentMovements ?? [];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[#6b7194]">
        <Loader2 className="mr-2 animate-spin" size={20} />
        Chargement des alertes...
      </div>
    );
  }

  if (isError) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        Impossible de charger les alertes. Vérifiez la connexion au backend
        et votre authentification.
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      {/* En-tête */}
      <div className="mb-8">
        <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
          <Bell size={17} />
          Surveillance
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Alertes
        </h1>

        <p className="mt-2 text-sm text-[#6b7194]">
          Visualisez les produits sous le seuil minimum et l'activité récente
          du stock.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Alertes de stock bas */}
        <section className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-red-100 p-3 text-red-600">
              <AlertTriangle size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-[#0f1535]">
                Stock bas
              </h2>
              <p className="text-sm text-[#6b7194]">
                Produits dont la quantité est inférieure au seuil défini.
              </p>
            </div>
          </div>

          {lowStock.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#e9ebf5] bg-[#fafaff] p-6 text-center text-sm text-[#9a9db5]">
              Aucune alerte de stock bas. Tout est sous contrôle.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#e9ebf5] text-[#6b7194]">
                    <th className="pb-3 font-medium">Produit</th>
                    <th className="pb-3 font-medium">Entrepôt</th>
                    <th className="pb-3 font-medium text-right">Actuel</th>
                    <th className="pb-3 font-medium text-right">Seuil</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#f2f3f9]">
                  {lowStock.map((alert) => (
                    <tr key={`${alert.productId}-${alert.warehouseId}`}>
                      <td className="py-3">
                        <p className="font-medium text-[#0f1535]">
                          {alert.productName}
                        </p>
                        <p className="text-xs text-[#9a9db5]">
                          {alert.productReference}
                        </p>
                      </td>
                      <td className="py-3 text-[#6b7194]">
                        {alert.warehouseName}
                      </td>
                      <td className="py-3 text-right font-semibold text-red-600">
                        {alert.currentQuantity}
                      </td>
                      <td className="py-3 text-right text-[#6b7194]">
                        {alert.minStock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Mouvements récents */}
        <section className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
          <div className="mb-5 flex items-center gap-3">
            <div className="rounded-xl bg-[#eeedfc] p-3 text-[#6d5ef0]">
              <ArrowLeftRight size={21} />
            </div>

            <div>
              <h2 className="font-semibold text-[#0f1535]">
                Mouvements récents
              </h2>
              <p className="text-sm text-[#6b7194]">
                Les 10 derniers mouvements enregistrés.
              </p>
            </div>
          </div>

          {movements.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#e9ebf5] bg-[#fafaff] p-6 text-center text-sm text-[#9a9db5]">
              Aucun mouvement récent.
            </div>
          ) : (
            <div className="space-y-3">
              {movements.map((movement) => {
                const style =
                  movementStyle[movement.type] ??
                  "bg-gray-100 text-gray-700";

                return (
                  <div
                    key={movement.id}
                    className="flex items-center justify-between rounded-xl border border-[#f2f3f9] p-4"
                  >
                    <div>
                      <p className="font-medium text-[#0f1535]">
                        {movement.productName}
                      </p>
                      <p className="text-xs text-[#9a9db5]">
                        {movement.warehouseName} ·{" "}
                        {new Date(movement.createdAt).toLocaleString("fr-FR")}
                      </p>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${style}`}
                      >
                        {movementLabels[movement.type] ?? movement.type}
                      </span>
                      <span className="text-sm font-semibold text-[#0f1535]">
                        {movement.quantity > 0 ? "+" : ""}
                        {movement.quantity}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

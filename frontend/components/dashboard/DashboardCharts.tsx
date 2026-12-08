"use client";

import { groupMovementsByDay } from "@/lib/dashboard-charts";

interface WarehouseStock {
  id: number;
  name: string;
  quantity: number;
}

interface ChartMovement {
  type: string;
  quantity: number;
  createdAt: string;
}

export default function DashboardCharts({
  stockByWarehouse,
  movements,
  loading,
}: {
  stockByWarehouse: WarehouseStock[];
  movements: ChartMovement[];
  loading: boolean;
}) {
  if (loading) {
    return (
      <div className="grid gap-6 lg:grid-cols-2">
        {[0, 1].map((index) => (
          <div
            key={index}
            className="h-72 rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm"
          >
            <div className="h-full w-full rounded-xl bg-[#f3f4fb] motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    );
  }

  const sortedWarehouses = [...stockByWarehouse].sort(
    (first, second) => second.quantity - first.quantity
  );
  const maxWarehouseQuantity = Math.max(
    ...sortedWarehouses.map((warehouse) => warehouse.quantity),
    1
  );

  const dailyMovements = groupMovementsByDay(movements);
  const maxDailyQuantity = Math.max(
    ...dailyMovements.map((day) => Math.max(day.entrees, day.sorties)),
    1
  );
  const hasDailyMovements = dailyMovements.some(
    (day) => day.entrees > 0 || day.sorties > 0
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      {/* Graphique A — Stock par entrepôt */}
      <figure className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
        <figcaption className="font-semibold text-[#0f1535]">
          Stock par entrepôt
        </figcaption>

        {sortedWarehouses.length === 0 ? (
          <p className="mt-6 text-sm text-[#9a9db5]">
            Aucun entrepôt enregistré.
          </p>
        ) : (
          <>
            <ul className="mt-6 space-y-4">
              {sortedWarehouses.map((warehouse) => {
                const width =
                  (warehouse.quantity / maxWarehouseQuantity) * 100;

                return (
                  <li key={warehouse.id}>
                    <div className="flex items-center justify-between gap-3 text-sm">
                      <span className="font-medium text-[#343b60]">
                        {warehouse.name}
                      </span>
                      <span className="font-semibold text-[#0f1535]">
                        {warehouse.quantity}
                      </span>
                    </div>

                    <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-[#f3f4fb]">
                      <div
                        title={`${warehouse.name} : ${warehouse.quantity} unités`}
                        className="h-full rounded-full motion-safe:transition-all"
                        style={{
                          width: `${width}%`,
                          backgroundColor: "var(--primary)",
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>

            <table className="sr-only">
              <caption>Stock par entrepôt</caption>
              <thead>
                <tr>
                  <th scope="col">Entrepôt</th>
                  <th scope="col">Quantité</th>
                </tr>
              </thead>
              <tbody>
                {sortedWarehouses.map((warehouse) => (
                  <tr key={warehouse.id}>
                    <td>{warehouse.name}</td>
                    <td>{warehouse.quantity}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </figure>

      {/* Graphique B — Entrées et sorties sur 14 jours */}
      <figure className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
        <figcaption className="font-semibold text-[#0f1535]">
          Entrées et sorties — 14 derniers jours
        </figcaption>

        {!hasDailyMovements ? (
          <p className="mt-6 text-sm text-[#9a9db5]">
            Aucun mouvement sur les 14 derniers jours.
          </p>
        ) : (
          <>
            <div className="mt-6 flex h-48 items-end gap-1">
              {dailyMovements.map((day) => (
                <div
                  key={day.day}
                  className="flex h-full min-w-0 flex-1 flex-col justify-end"
                >
                  <div className="flex h-40 items-end justify-center gap-0.5">
                    <div
                      title={`${day.day} : ${day.entrees} entrées`}
                      className="w-1/2 rounded-t bg-green-600 motion-safe:transition-all"
                      style={{
                        height: `${(day.entrees / maxDailyQuantity) * 100}%`,
                      }}
                    />
                    <div
                      title={`${day.day} : ${day.sorties} sorties`}
                      className="w-1/2 rounded-t bg-red-600 motion-safe:transition-all"
                      style={{
                        height: `${(day.sorties / maxDailyQuantity) * 100}%`,
                      }}
                    />
                  </div>

                  <span className="mt-2 text-center text-[10px] text-[#6b7194]">
                    {day.day}
                  </span>
                </div>
              ))}
            </div>

            <div className="mt-4 flex items-center gap-4 text-xs text-[#6b7194]">
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-green-600"
                />
                Entrées
              </span>
              <span className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-red-600"
                />
                Sorties
              </span>
            </div>

            <table className="sr-only">
              <caption>Entrées et sorties — 14 derniers jours</caption>
              <thead>
                <tr>
                  <th scope="col">Jour</th>
                  <th scope="col">Entrées</th>
                  <th scope="col">Sorties</th>
                </tr>
              </thead>
              <tbody>
                {dailyMovements.map((day) => (
                  <tr key={day.day}>
                    <td>{day.day}</td>
                    <td>{day.entrees}</td>
                    <td>{day.sorties}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </figure>
    </div>
  );
}

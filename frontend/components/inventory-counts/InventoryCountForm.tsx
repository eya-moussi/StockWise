"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, PackageSearch } from "lucide-react";

import { createInventoryCount } from "@/lib/api";
import { productsService, type Product } from "@/services/products";
import { stockLevelsService } from "@/services/stock-levels";
import { warehousesService } from "@/services/warehouses";

interface CountRow {
  product: Product;
  theoreticalQty: number;
}

interface InventoryCountLinePayload {
  productId: number;
  countedQty: number;
  justification?: string;
}

async function fetchAllProducts(): Promise<Product[]> {
  const firstPage = await productsService.getAll({
    page: 1,
    limit: 100,
    sortBy: "name",
    sortOrder: "asc",
  });

  const products = [...firstPage.data];

  for (let page = 2; page <= firstPage.totalPages; page += 1) {
    const nextPage = await productsService.getAll({
      page,
      limit: 100,
      sortBy: "name",
      sortOrder: "asc",
    });

    products.push(...nextPage.data);
  }

  return products;
}

function parseCount(value: string): number | null {
  if (value.trim() === "") {
    return null;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return null;
  }

  return parsed;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (
      error as {
        response?: { data?: { message?: string | string[] } };
      }
    ).response;

    const message = response?.data?.message;

    if (Array.isArray(message)) {
      return message.join(" ");
    }

    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }

  return fallback;
}

function differenceClass(difference: number): string {
  if (difference > 0) {
    return "text-amber-600";
  }

  if (difference < 0) {
    return "text-red-600";
  }

  return "text-[#6b7194]";
}

function formatDifference(difference: number): string {
  if (difference > 0) {
    return `+${difference}`;
  }

  return String(difference);
}

export default function InventoryCountForm() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [warehouseId, setWarehouseId] = useState("");
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [justifications, setJustifications] = useState<
    Record<number, string>
  >({});
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});

  const warehousesQuery = useQuery({
    queryKey: ["warehouses"],
    queryFn: warehousesService.getAll,
  });

  const productsQuery = useQuery({
    queryKey: ["products", "all"],
    queryFn: fetchAllProducts,
  });

  const stockLevelsQuery = useQuery({
    queryKey: ["stock-levels"],
    queryFn: stockLevelsService.getAll,
  });

  const selectedWarehouseId = Number(warehouseId);

  const rows = useMemo<CountRow[]>(() => {
    if (!productsQuery.data || selectedWarehouseId < 1) {
      return [];
    }

    const quantityByProduct = new Map<number, number>(
      (stockLevelsQuery.data ?? [])
        .filter((level) => level.warehouseId === selectedWarehouseId)
        .map((level) => [level.productId, level.quantity]),
    );

    return productsQuery.data.map((product) => ({
      product,
      theoreticalQty: quantityByProduct.get(product.id) ?? 0,
    }));
  }, [productsQuery.data, selectedWarehouseId, stockLevelsQuery.data]);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) {
      return rows;
    }

    return rows.filter(
      ({ product }) =>
        product.name.toLowerCase().includes(term) ||
        product.reference.toLowerCase().includes(term),
    );
  }, [rows, search]);

  const countedRows = useMemo(
    () =>
      rows
        .map(({ product, theoreticalQty }) => ({
          product,
          theoreticalQty,
          counted: parseCount(counts[product.id] ?? ""),
        }))
        .filter(
          (row): row is CountRow & { counted: number } => row.counted !== null,
        ),
    [rows, counts],
  );

  const discrepancyCount = countedRows.filter(
    (row) => row.counted - row.theoreticalQty !== 0,
  ).length;

  const netDifference = countedRows.reduce(
    (total, row) => total + (row.counted - row.theoreticalQty),
    0,
  );

  const mutation = useMutation({
    mutationFn: (lines: InventoryCountLinePayload[]) =>
      createInventoryCount({
        warehouseId: selectedWarehouseId,
        lines,
      }),
    onSuccess: async (created: { id?: number } | null) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["inventory-counts"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-levels"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
      ]);

      if (created && typeof created.id === "number") {
        router.push(`/inventory-counts/${created.id}`);
      } else {
        router.push("/inventory-counts");
      }

      router.refresh();
    },
    onError: (mutationError: unknown) => {
      console.error("CREATE INVENTORY COUNT ERROR:", mutationError);
      setError(
        getErrorMessage(
          mutationError,
          "Impossible de créer l'inventaire. Veuillez vérifier vos données.",
        ),
      );
    },
  });

  function updateCount(productId: number, value: string) {
    setCounts((previous) => ({ ...previous, [productId]: value }));
    setRowErrors((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });
    setError("");
  }

  function updateJustification(productId: number, value: string) {
    setJustifications((previous) => ({ ...previous, [productId]: value }));
    setRowErrors((previous) => {
      const next = { ...previous };
      delete next[productId];
      return next;
    });
    setError("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (warehousesQuery.isLoading || productsQuery.isLoading) {
      setError("Veuillez attendre le chargement des entrepôts et des produits.");
      return;
    }

    if (!Number.isInteger(selectedWarehouseId) || selectedWarehouseId < 1) {
      setError("Veuillez sélectionner un entrepôt.");
      return;
    }

    if (enteredRowCount(rows, counts) === 0) {
      setError("Veuillez saisir une quantité comptée pour au moins un produit.");
      return;
    }

    const nextRowErrors: Record<number, string> = {};
    const lines: InventoryCountLinePayload[] = [];

    for (const { product, theoreticalQty } of rows) {
      const rawValue = counts[product.id] ?? "";

      if (rawValue.trim() === "") {
        continue;
      }

      const countedQty = parseCount(rawValue);

      if (countedQty === null) {
        nextRowErrors[product.id] =
          "Saisissez un nombre entier supérieur ou égal à 0.";
        continue;
      }

      const difference = countedQty - theoreticalQty;
      const justification = (justifications[product.id] ?? "").trim();

      if (difference !== 0 && !justification) {
        nextRowErrors[product.id] =
          "Une justification est obligatoire en cas d'écart non nul.";
        continue;
      }

      lines.push({
        productId: product.id,
        countedQty,
        ...(justification ? { justification } : {}),
      });
    }

    if (Object.keys(nextRowErrors).length > 0) {
      setRowErrors(nextRowErrors);
      setError("Veuillez corriger les produits signalés avant de créer l'inventaire.");
      return;
    }

    mutation.mutate(lines);
  }

  const dataError =
    warehousesQuery.isError || productsQuery.isError || stockLevelsQuery.isError;

  const inputClass =
    "w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] transition placeholder:text-[#9298b4] focus:border-[#6d5ef0] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <form className="space-y-6" onSubmit={handleSubmit}>
      <div>
        <label
          htmlFor="warehouse"
          className="mb-2 block text-sm font-medium text-[#343b60]"
        >
          Entrepôt *
        </label>

        <select
          id="warehouse"
          value={warehouseId}
          onChange={(event) => {
            setWarehouseId(event.target.value);
            setCounts({});
            setJustifications({});
            setRowErrors({});
            setError("");
          }}
          className={inputClass}
          disabled={warehousesQuery.isLoading}
          required
        >
          <option value="">
            {warehousesQuery.isLoading
              ? "Chargement des entrepôts..."
              : "Sélectionnez un entrepôt"}
          </option>

          {(warehousesQuery.data ?? []).map((warehouse) => (
            <option key={warehouse.id} value={warehouse.id}>
              {warehouse.name}
            </option>
          ))}
        </select>

        <p className="mt-2 text-xs text-[#9298b4]">
          L’inventaire compare les quantités saisies avec le stock actuellement
          enregistré pour l’entrepôt sélectionné.
        </p>
      </div>

      {dataError && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <div>
            <p className="font-semibold">Impossible de charger les données d’inventaire.</p>
            <p className="mt-1">
              Vérifiez votre connexion et réessayez avant de créer un inventaire.
            </p>
            <button
              type="button"
              className="mt-3 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
              onClick={() => {
                void warehousesQuery.refetch();
                void productsQuery.refetch();
                void stockLevelsQuery.refetch();
              }}
            >
              Réessayer
            </button>
          </div>
        </div>
      )}

      {selectedWarehouseId > 0 && !dataError && (
        <div className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
          <div className="flex flex-col gap-4 border-b border-[#e9ebf5] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#0f1535]">
                Produits de cet entrepôt
              </h3>
              <p className="mt-1 text-xs text-[#6b7194]">
                Saisissez la quantité physique trouvée pour chaque produit compté.
              </p>
            </div>

            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Rechercher par nom ou référence"
              aria-label="Rechercher un produit par nom ou référence"
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-3 py-2 text-sm text-[#0f1535] transition placeholder:text-[#9298b4] focus:border-[#6d5ef0] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] sm:max-w-xs"
            />
          </div>

          {productsQuery.isLoading || stockLevelsQuery.isLoading ? (
            <div className="space-y-3 p-5">
              {[0, 1, 2].map((item) => (
                <div
                  key={item}
                  className="h-12 motion-safe:animate-pulse rounded-xl bg-[#eef0f7]"
                />
              ))}
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
              <PackageSearch size={32} className="text-[#9298b4]" />
              <p className="text-sm font-medium text-[#343b60]">
                {rows.length === 0
                  ? "Aucun produit n'est disponible."
                  : "Aucun produit ne correspond à votre recherche."}
              </p>
              <p className="text-xs text-[#9298b4]">
                {rows.length === 0
                  ? "Ajoutez des produits avant de créer un inventaire."
                  : "Essayez un autre nom ou une autre référence."}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px]">
                <thead className="bg-[#f8f8fd]">
                  <tr className="border-b border-[#e9ebf5] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
                    <th className="px-5 py-3">Produit</th>
                    <th className="px-5 py-3 text-right">Théorique</th>
                    <th className="px-5 py-3">Compté</th>
                    <th className="px-5 py-3 text-right">Écart</th>
                    <th className="px-5 py-3">Justification</th>
                  </tr>
                </thead>

                <tbody>
                  {visibleRows.map(({ product, theoreticalQty }) => {
                    const rawValue = counts[product.id] ?? "";
                    const counted = parseCount(rawValue);
                    const hasInput = rawValue.trim() !== "";
                    const difference =
                      counted === null ? null : counted - theoreticalQty;
                    const rowError = rowErrors[product.id];

                    return (
                      <tr
                        key={product.id}
                        className="border-b border-[#f0f1f8] align-top last:border-0"
                      >
                        <td className="px-5 py-4">
                          <p className="text-sm font-semibold text-[#0f1535]">
                            {product.name}
                          </p>
                          <p className="mt-0.5 text-xs text-[#9298b4]">
                            {product.reference}
                          </p>
                        </td>

                        <td className="px-5 py-4 text-right text-sm font-medium text-[#343b60]">
                          {theoreticalQty}
                        </td>

                        <td className="px-5 py-4">
                          <input
                            type="number"
                            min="0"
                            step="1"
                            inputMode="numeric"
                            value={rawValue}
                            onChange={(event) =>
                              updateCount(product.id, event.target.value)
                            }
                            placeholder="Non compté"
                            aria-label={`Quantité comptée pour ${product.name}`}
                            className="w-32 rounded-lg border border-[#e9ebf5] bg-[#fafaff] px-3 py-2 text-sm text-[#0f1535] transition focus:border-[#6d5ef0] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0]"
                          />

                          {rowError && (
                            <p className="mt-1 max-w-[220px] text-xs text-red-600">
                              {rowError}
                            </p>
                          )}
                        </td>

                        <td
                          className={`px-5 py-4 text-right text-sm font-semibold ${
                            difference === null
                              ? "text-[#9298b4]"
                              : differenceClass(difference)
                          }`}
                        >
                          {difference === null
                            ? "—"
                            : formatDifference(difference)}
                        </td>

                        <td className="px-5 py-4">
                          {difference !== null && difference !== 0 ? (
                            <input
                              type="text"
                              value={justifications[product.id] ?? ""}
                              onChange={(event) =>
                                updateJustification(
                                  product.id,
                                  event.target.value,
                                )
                              }
                              placeholder="Expliquez l'écart"
                              aria-label={`Justification pour ${product.name}`}
                              className="w-56 rounded-lg border border-[#e9ebf5] bg-[#fafaff] px-3 py-2 text-sm text-[#0f1535] transition placeholder:text-[#9298b4] focus:border-[#6d5ef0] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0]"
                            />
                          ) : (
                            <span className="text-sm text-[#9298b4]">
                              {hasInput ? "Non requis" : "—"}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
        >
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {selectedWarehouseId > 0 && countedRows.length > 0 && !dataError && (
        <div className="flex flex-col gap-4 rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            <span className="text-[#6b7194]">
              <span className="font-semibold text-[#0f1535]">
                {countedRows.length}
              </span>{" "}
              {countedRows.length === 1 ? "produit compté" : "produits comptés"}
            </span>

            <span
              className={
                discrepancyCount > 0
                  ? "font-semibold text-amber-600"
                  : "text-[#6b7194]"
              }
            >
              {discrepancyCount}{" "}
              {discrepancyCount === 1 ? "écart" : "écarts"}
            </span>

            <span className={differenceClass(netDifference)}>
              Écart net {formatDifference(netDifference)}
            </span>
          </div>

          <button
            type="submit"
            disabled={mutation.isPending || dataError}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#6d5ef0] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mutation.isPending ? (
              "Création de l'inventaire..."
            ) : (
              <>
                <CheckCircle2 size={17} />
                Créer l’inventaire
              </>
            )}
          </button>
        </div>
      )}
    </form>
  );
}

function enteredRowCount(
  rows: CountRow[],
  counts: Record<number, string>,
): number {
  return rows.filter(({ product }) => (counts[product.id] ?? "").trim() !== "")
    .length;
}

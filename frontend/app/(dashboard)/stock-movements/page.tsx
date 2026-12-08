
"use client";

import RoleGate from "@/components/RoleGate";
import Pagination from "@/components/Pagination";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowUpRight,
  ArrowLeftRight,
  RotateCcw,
  Search,
  Plus,
  Package,
  Truck,
  SlidersHorizontal,
} from "lucide-react";

import { stockMovementsService, StockMovement } from "@/services/stock-movements";
import { productsService } from "@/services/products";
import { warehousesService } from "@/services/warehouses";

const PAGE_SIZE = 10;

const movementLabels: Record<string, string> = {
  IN: "Entrée",
  OUT: "Sortie",
  TRANSFER: "Transfert",
  RETURN_CLIENT: "Retour client",
  RETURN_SUPPLIER: "Retour fournisseur",
  CORRECTION: "Correction",
};

function getMovementStyle(type: string) {
  switch (type) {
    case "IN":
      return "bg-green-50 text-green-700";
    case "OUT":
      return "bg-red-50 text-red-700";
    case "TRANSFER":
      return "bg-blue-50 text-blue-700";
    case "RETURN_CLIENT":
    case "RETURN_SUPPLIER":
      return "bg-orange-50 text-orange-700";
    default:
      return "bg-purple-50 text-purple-700";
  }
}

function getMovementIcon(type: string) {
  switch (type) {
    case "IN":
      return <ArrowDownLeft size={16} />;
    case "OUT":
      return <ArrowUpRight size={16} />;
    case "TRANSFER":
      return <ArrowLeftRight size={16} />;
    default:
      return <RotateCcw size={16} />;
  }
}

function getDirectionLabel(direction: string) {
  return direction === "IN" ? "Entrée" : "Sortie";
}

function getDirectionStyle(direction: string) {
  return direction === "IN"
    ? "bg-green-50 text-green-700"
    : "bg-red-50 text-red-700";
}

function getDirectionIcon(direction: string) {
  return direction === "IN" ? (
    <ArrowDownLeft size={14} />
  ) : (
    <ArrowUpRight size={14} />
  );
}

export default function StockMovementsPage() {
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const {
    data: movements = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["stock-movements", productId, warehouseId],
    queryFn: () =>
      stockMovementsService.getAll({
        productId: productId ? Number(productId) : undefined,
        warehouseId: warehouseId ? Number(warehouseId) : undefined,
      }),
  });

  const { data: productsData } = useQuery({
    queryKey: ["products"],
    queryFn: () => productsService.getAll({ limit: 100 }),
  });

  const { data: warehouses = [] } = useQuery({
    queryKey: ["warehouses"],
    queryFn: warehousesService.getAll,
  });

  const products = productsData?.data ?? [];

  const filteredMovements = movements.filter((movement) => {
    const searchText = search.toLowerCase();

    return (
      movement.product?.name?.toLowerCase().includes(searchText) ||
      movement.product?.reference?.toLowerCase().includes(searchText) ||
      movement.reference?.toLowerCase().includes(searchText) ||
      movement.externalReference?.toLowerCase().includes(searchText) ||
      movement.warehouse?.name?.toLowerCase().includes(searchText)
    );
  });

  const totalPages = Math.max(
    1,
    Math.ceil(filteredMovements.length / PAGE_SIZE),
  );
  const currentPage = Math.min(page, totalPages);
  const paginatedMovements = filteredMovements.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function formatDate(date: string) {
    return new Date(date).toLocaleString("fr-FR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  }

  return (
    <div className="mx-auto max-w-7xl">
      
{/* En-tête */}
<div className="mb-8 flex flex-col gap-5">
  <div>
    <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
      <Package size={17} />
      Gestion du stock
    </div>

    <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
      Mouvements de stock
    </h1>

    <p className="mt-2 text-sm text-[#6b7194]">
      Consultez l&apos;historique des entrées, sorties, transferts et retours.
    </p>
  </div>

  <div className="flex flex-wrap gap-3">
    <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
<Link
      href="/stock-movements/create"
      className="inline-flex items-center gap-2 rounded-xl bg-[#6d5ef0] px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0]"
    >
      <Plus size={18} />
      Nouveau mouvement
    </Link>
</RoleGate>

    <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
<Link
      href="/stock-movements/transfer"
      className="inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-700 transition hover:bg-blue-100"
    >
      <ArrowLeftRight size={18} />
      Transfert
    </Link>
</RoleGate>

    <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
<Link
      href="/stock-movements/return"
      className="inline-flex items-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-3 text-sm font-semibold text-orange-700 transition hover:bg-orange-100"
    >
      <Truck size={18} />
      Retour
    </Link>
</RoleGate>

    <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
<Link
      href="/stock-movements/correction"
      className="inline-flex items-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-4 py-3 text-sm font-semibold text-purple-700 transition hover:bg-purple-100"
    >
      <SlidersHorizontal size={18} />
      Correction
    </Link>
</RoleGate>
  </div>
</div>


      {/* Filtres */}
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-xl border border-[#e9ebf5] bg-white px-4 py-3 shadow-sm focus-within:ring-2 focus-within:ring-[#6d5ef0]">
          <Search size={18} className="shrink-0 text-[#9298b4]" />
          <input
            aria-label="Rechercher un mouvement"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Rechercher..."
            className="w-full bg-transparent text-sm text-[#0f1535] placeholder:text-[#9298b4]"
          />
        </div>

        <select
          aria-label="Filtrer par produit"
          value={productId}
          onChange={(event) => {
            setProductId(event.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#e9ebf5] bg-white px-4 py-3 text-sm text-[#343b60] focus:border-[#6d5ef0]"
        >
          <option value="">Tous les produits</option>
          {products.map((product) => (
            <option key={product.id} value={product.id}>
              {product.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filtrer par entrepôt"
          value={warehouseId}
          onChange={(event) => {
            setWarehouseId(event.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-[#e9ebf5] bg-white px-4 py-3 text-sm text-[#343b60] focus:border-[#6d5ef0]"
        >
          <option value="">Tous les entrepôts</option>
          {warehouses.map((warehouse) => (
            <option key={warehouse.id} value={warehouse.id}>
              {warehouse.name}
            </option>
          ))}
        </select>
      </div>

      {/* Erreur */}
      {isError && (
        <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          <p>Impossible de charger les mouvements. Vérifiez la connexion au backend et votre authentification.</p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 font-medium transition-colors hover:bg-red-100"
          >
            Réessayer
          </button>
        </div>
      )}

      {/* Tableau */}
      <div className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1180px]">
            <thead className="bg-[#f8f8fd]">
              <tr className="border-b border-[#e9ebf5] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
                <th className="px-5 py-4">Référence</th>
                <th className="px-5 py-4">Type</th>
                <th className="px-5 py-4">Sens</th>
                <th className="px-5 py-4">Produit</th>
                <th className="px-5 py-4">Quantité</th>
                <th className="px-5 py-4">Entrepôt</th>
                <th className="px-5 py-4">Emplacement</th>
                <th className="px-5 py-4">Réf. externe</th>
                <th className="px-5 py-4">Date</th>
              </tr>
            </thead>

            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-sm text-[#6b7194]">
                    Chargement des mouvements...
                  </td>
                </tr>
              ) : isError ? null : filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-sm text-[#9298b4]">
                    Aucun mouvement trouvé.
                  </td>
                </tr>
              ) : (
                paginatedMovements.map((movement: StockMovement) => (
                  <tr
                    key={movement.id}
                    className="border-b border-[#f0f1f8] last:border-0 hover:bg-[#fafaff]"
                  >
                    <td className="px-5 py-4">
                      <Link
                        href={`/stock-movements/${movement.id}`}
                        className="font-mono text-xs font-semibold text-[#343b60] hover:text-[#6d5ef0] hover:underline"
                      >
                        {movement.reference}
                      </Link>
                    </td>

                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${getMovementStyle(movement.type)}`}>
                        {getMovementIcon(movement.type)}
                        {movementLabels[movement.type] ?? movement.type}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold ${getDirectionStyle(movement.direction)}`}>
                        {getDirectionIcon(movement.direction)}
                        {getDirectionLabel(movement.direction)}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <p className="text-sm font-semibold text-[#0f1535]">
                        {movement.product?.name ?? "—"}
                      </p>
                      <p className="mt-1 text-xs text-[#9298b4]">
                        {movement.product?.reference ?? "—"}
                      </p>
                    </td>

                    <td className={`px-5 py-4 text-sm font-semibold ${movement.direction === "IN" ? "text-green-700" : "text-red-700"}`}>
                      {movement.quantity}
                    </td>

                    <td className="px-5 py-4 text-sm text-[#343b60]">
                      {movement.warehouse?.name ?? "—"}
                    </td>

                    <td className="px-5 py-4 text-sm text-[#6b7194]">
                      {movement.location?.code ?? "—"}
                    </td>

                    <td className="px-5 py-4 text-sm text-[#6b7194]">
                      {movement.externalReference ?? "—"}
                    </td>

                    <td className="px-5 py-4 text-sm text-[#6b7194]">
                      {formatDate(movement.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Pagination
        page={currentPage}
        totalPages={totalPages}
        totalItems={filteredMovements.length}
        itemLabel="mouvement(s)"
        onPageChange={setPage}
      />
    </div>
  );
}

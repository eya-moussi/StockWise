
"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight } from "lucide-react";

import { productsService } from "@/services/products";
import { warehousesService } from "@/services/warehouses";
import { locationsService } from "@/services/locations";
import { stockLevelsService } from "@/services/stock-levels";
import { stockMovementsService } from "@/services/stock-movements";

type MovementDirection = "IN" | "OUT";

export default function CreateStockMovementPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [type, setType] = useState<MovementDirection>("IN");
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [locationId, setLocationId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [formError, setFormError] = useState("");

  const { data: productsData, isLoading: productsLoading } = useQuery({
    queryKey: ["products"],
    queryFn: () => productsService.getAll({ limit: 100 }),
  });

  const { data: warehouses = [], isLoading: warehousesLoading } = useQuery({
    queryKey: ["warehouses"],
    queryFn: warehousesService.getAll,
  });

  const { data: stockLevels = [] } = useQuery({
    queryKey: ["stock-levels"],
    queryFn: stockLevelsService.getAll,
  });

  const selectedWarehouseId = Number(warehouseId);

  const {
    data: locations = [],
    isLoading: locationsLoading,
  } = useQuery({
    queryKey: ["locations", selectedWarehouseId],
    queryFn: () => locationsService.getAll(selectedWarehouseId),
    enabled: selectedWarehouseId > 0,
  });

  const locationRequired = selectedWarehouseId > 0 && locations.length > 0;

  const mutation = useMutation({
    mutationFn: async () => {
      const data = {
        productId: Number(productId),
        warehouseId: selectedWarehouseId,
        quantity: Number(quantity),
        ...(locationId ? { locationId: Number(locationId) } : {}),
      };

      if (type === "IN") {
        return stockMovementsService.createIn(data);
      }

      return stockMovementsService.createOut(data);
    },

    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stock-movements"] }),
        queryClient.invalidateQueries({ queryKey: ["products"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-levels"] }),
      ]);

      router.push("/stock-movements");
    },

    onError: (error) => {
      console.error("Erreur création mouvement :", error);
      setFormError(
        "Impossible d'enregistrer le mouvement. Vérifiez vos droits, les données et la disponibilité du stock."
      );
    },
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    const quantityNumber = Number(quantity);
    const productNumber = Number(productId);

    if (!productId || !warehouseId) {
      setFormError("Veuillez sélectionner un produit et un entrepôt.");
      return;
    }

    if (!Number.isInteger(productNumber) || productNumber < 1) {
      setFormError("Veuillez sélectionner un produit valide.");
      return;
    }

    if (!Number.isInteger(quantityNumber) || quantityNumber <= 0) {
      setFormError("La quantité doit être un entier strictement positif.");
      return;
    }

    if (selectedWarehouseId > 0 && locationsLoading) {
      setFormError("Veuillez attendre le chargement des emplacements.");
      return;
    }

    if (locationRequired && !locationId) {
      setFormError(
        "Veuillez sélectionner un emplacement pour cet entrepôt.",
      );
      return;
    }

    if (
      locationId &&
      !locations.some((location) => location.id === Number(locationId))
    ) {
      setFormError("Veuillez sélectionner un emplacement valide.");
      return;
    }

    mutation.mutate();
  }

  const selectedProductId = Number(productId);
  const enforceStock = type === "OUT";

  const warehouseIdsForProduct = new Set(
    stockLevels
      .filter((level) => level.productId === selectedProductId)
      .filter((level) => (enforceStock ? level.quantity > 0 : true))
      .map((level) => level.warehouseId),
  );
  const productIdsForWarehouse = new Set(
    stockLevels
      .filter((level) => level.warehouseId === selectedWarehouseId)
      .filter((level) => (enforceStock ? level.quantity > 0 : true))
      .map((level) => level.productId),
  );

  const allProducts = productsData?.data ?? [];
  const products =
    selectedWarehouseId > 0 && productIdsForWarehouse.size > 0
      ? allProducts.filter((product) => productIdsForWarehouse.has(product.id))
      : allProducts;
  const filteredWarehouses =
    selectedProductId > 0 && warehouseIdsForProduct.size > 0
      ? warehouses.filter((warehouse) => warehouseIdsForProduct.has(warehouse.id))
      : warehouses;

  return (
    <div className="mx-auto max-w-4xl">
      {/* Retour */}
      <Link
        href="/stock-movements"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#6b7194] transition hover:text-[#6d5ef0]"
      >
        <ArrowLeft size={17} />
        Retour à l&apos;historique
      </Link>

      {/* En-tête */}
      <div className="mb-8">
        <p className="mb-2 text-sm text-[#6b7194]">Gestion du stock</p>
        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Nouveau mouvement
        </h1>
        <p className="mt-2 text-sm text-[#6b7194]">
          Enregistrez une entrée ou une sortie de stock.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm sm:p-8"
      >
        {/* Type de mouvement */}
        <div className="mb-7">
          <p className="mb-3 block text-sm font-semibold text-[#343b60]">
            Type de mouvement
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => {
                setType("IN");
              }}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                type === "IN"
                  ? "border-green-300 bg-green-50 ring-1 ring-green-200"
                  : "border-[#e9ebf5] hover:bg-[#fafaff]"
              }`}
            >
              <span className="rounded-lg bg-green-100 p-2 text-green-700">
                <ArrowDownLeft size={20} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#0f1535]">
                  Entrée
                </span>
                <span className="mt-1 block text-xs text-[#6b7194]">
                  Ajouter du stock
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setType("OUT")}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                type === "OUT"
                  ? "border-red-300 bg-red-50 ring-1 ring-red-200"
                  : "border-[#e9ebf5] hover:bg-[#fafaff]"
              }`}
            >
              <span className="rounded-lg bg-red-100 p-2 text-red-700">
                <ArrowUpRight size={20} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#0f1535]">
                  Sortie
                </span>
                <span className="mt-1 block text-xs text-[#6b7194]">
                  Retirer du stock
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          {/* Produit */}
          <div>
            <label
              htmlFor="movement-product"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Produit *
            </label>
            <select
              id="movement-product"
              value={productId}
              onChange={(event) => {
                const next = event.target.value;
                setProductId(next);
                const nextId = Number(next);
                if (nextId > 0 && warehouseId) {
                  const allowed = new Set(
                    stockLevels
                      .filter((level) => level.productId === nextId)
                      .filter((level) => (enforceStock ? level.quantity > 0 : true))
                      .map((level) => level.warehouseId),
                  );
                  if (allowed.size > 0 && !allowed.has(Number(warehouseId))) {
                    setWarehouseId("");
                    setLocationId("");
                  }
                }
              }}
              disabled={productsLoading}
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0] disabled:opacity-60"
              required
            >
              <option value="">
                {productsLoading
                  ? "Chargement..."
                  : selectedWarehouseId > 0
                    ? "Sélectionner un produit (de cet entrepôt)"
                    : "Sélectionner un produit"}
              </option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.reference} — {product.name}
                </option>
              ))}
            </select>
            {selectedWarehouseId > 0 && products.length === 0 && (
              <p className="mt-2 text-xs text-[#9298b4]">
                Aucun produit associé à cet entrepôt.
              </p>
            )}
          </div>

          {/* Entrepôt */}
          <div>
            <label
              htmlFor="movement-warehouse"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Entrepôt *
            </label>
            <select
              id="movement-warehouse"
              value={warehouseId}
              onChange={(event) => {
                const next = event.target.value;
                setWarehouseId(next);
                setLocationId("");
                const nextId = Number(next);
                if (nextId > 0 && productId) {
                  const allowed = new Set(
                    stockLevels
                      .filter((level) => level.warehouseId === nextId)
                      .filter((level) => (enforceStock ? level.quantity > 0 : true))
                      .map((level) => level.productId),
                  );
                  if (allowed.size > 0 && !allowed.has(Number(productId))) {
                    setProductId("");
                  }
                }
              }}
              disabled={warehousesLoading}
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0] disabled:opacity-60"
              required
            >
              <option value="">
                {warehousesLoading
                  ? "Chargement..."
                  : selectedProductId > 0
                    ? "Sélectionner un entrepôt (de ce produit)"
                    : "Sélectionner un entrepôt"}
              </option>
              {filteredWarehouses.map((warehouse) => (
                <option key={warehouse.id} value={warehouse.id}>
                  {warehouse.name}
                </option>
              ))}
            </select>
            {selectedProductId > 0 && filteredWarehouses.length === 0 && (
              <p className="mt-2 text-xs text-[#9298b4]">
                Aucun entrepôt associé à ce produit.
              </p>
            )}
          </div>

          {/* Emplacement */}
          <div>
            <label
              htmlFor="movement-location"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Emplacement {locationRequired ? "*" : "(facultatif)"}
            </label>
            <select
              id="movement-location"
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              required={locationRequired}
              disabled={
                !warehouseId || locationsLoading || locations.length === 0
              }
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0] disabled:opacity-60"
            >
              <option value="">
                {!warehouseId
                  ? "Choisir d'abord un entrepôt"
                  : locationsLoading
                    ? "Chargement..."
                    : locations.length === 0
                      ? "Aucun emplacement pour cet entrepôt"
                      : "Sélectionner un emplacement"}
              </option>
              {locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.code} — {location.name}
                </option>
              ))}
            </select>
          </div>

          {/* Quantité */}
          <div>
            <label
              htmlFor="movement-quantity"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Quantité *
            </label>
            <input
              id="movement-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
              required
            />
          </div>
        </div>

        {formError && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {formError}
          </p>
        )}

        {/* Actions */}
        <div className="mt-8 flex flex-wrap gap-3 border-t border-[#e9ebf5] pt-6">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-[#6d5ef0] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mutation.isPending ? "Enregistrement..." : "Enregistrer le mouvement"}
          </button>

          <Link
            href="/stock-movements"
            className="rounded-xl border border-[#e9ebf5] px-6 py-3 text-sm font-medium text-[#343b60] transition hover:bg-[#f3f4fb]"
          >
            Annuler
          </Link>
        </div>
      </form>

      <p className="mt-4 text-xs text-[#9298b4]">
        * Champs obligatoires. Une sortie ne peut pas dépasser le stock disponible.
      </p>
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, MinusCircle, PlusCircle, SlidersHorizontal } from "lucide-react";

import { productsService } from "@/services/products";
import { warehousesService } from "@/services/warehouses";
import { stockLevelsService } from "@/services/stock-levels";
import { stockMovementsService } from "@/services/stock-movements";

type CorrectionMode = "ADD" | "REMOVE";

export default function CreateCorrectionPage() {
  const router = useRouter();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<CorrectionMode>("ADD");
  const [productId, setProductId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [reason, setReason] = useState("");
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

  const mutation = useMutation({
    mutationFn: () => {
      const direction = mode === "ADD" ? "IN" : "OUT";
      return stockMovementsService.createCorrection({
        productId: Number(productId),
        warehouseId: Number(warehouseId),
        quantity: Number(quantity),
        direction,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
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
      console.error("Erreur création correction :", error);
      setFormError(
        "Impossible d'enregistrer la correction. Vérifiez les données et le stock disponible.",
      );
    },
  });

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError("");

    const productNumber = Number(productId);
    const warehouseNumber = Number(warehouseId);
    const quantityNumber = Number(quantity);

    if (!productId || !warehouseId) {
      setFormError("Veuillez sélectionner un produit et un entrepôt.");
      return;
    }
    if (
      !Number.isInteger(productNumber) ||
      productNumber < 1 ||
      !Number.isInteger(warehouseNumber) ||
      warehouseNumber < 1
    ) {
      setFormError("Veuillez sélectionner des données valides.");
      return;
    }
    if (!Number.isInteger(quantityNumber) || quantityNumber <= 0) {
      setFormError("La quantité doit être un entier strictement positif.");
      return;
    }

    mutation.mutate();
  }

  const selectedProductId = Number(productId);
  const selectedWarehouseId = Number(warehouseId);

  const warehouseIdsForProduct = new Set(
    stockLevels
      .filter((level) => level.productId === selectedProductId)
      .map((level) => level.warehouseId),
  );
  const productIdsForWarehouse = new Set(
    stockLevels
      .filter((level) => level.warehouseId === selectedWarehouseId)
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
      <Link
        href="/stock-movements"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#6b7194] transition hover:text-[#6d5ef0]"
      >
        <ArrowLeft size={17} />
        Retour à l&apos;historique
      </Link>

      <div className="mb-8">
        <p className="mb-2 text-sm text-[#6b7194]">Gestion du stock</p>
        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Nouvelle correction
        </h1>
        <p className="mt-2 text-sm text-[#6b7194]">
          Ajustez le stock d&apos;un produit suite à un écart d&apos;inventaire ou une
          erreur de saisie.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="mb-7">
          <p className="mb-3 block text-sm font-semibold text-[#343b60]">
            Type de correction
          </p>

          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode("ADD")}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                mode === "ADD"
                  ? "border-green-300 bg-green-50 ring-1 ring-green-200"
                  : "border-[#e9ebf5] hover:bg-[#fafaff]"
              }`}
            >
              <span className="rounded-lg bg-green-100 p-2 text-green-700">
                <PlusCircle size={20} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#0f1535]">
                  Ajouter au stock
                </span>
                <span className="mt-1 block text-xs text-[#6b7194]">
                  Augmenter la quantité disponible
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => setMode("REMOVE")}
              className={`flex items-center gap-3 rounded-xl border p-4 text-left transition ${
                mode === "REMOVE"
                  ? "border-red-300 bg-red-50 ring-1 ring-red-200"
                  : "border-[#e9ebf5] hover:bg-[#fafaff]"
              }`}
            >
              <span className="rounded-lg bg-red-100 p-2 text-red-700">
                <MinusCircle size={20} />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#0f1535]">
                  Retirer du stock
                </span>
                <span className="mt-1 block text-xs text-[#6b7194]">
                  Diminuer la quantité disponible
                </span>
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="correction-product"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Produit *
            </label>
            <select
              id="correction-product"
              value={productId}
              onChange={(event) => {
                const next = event.target.value;
                setProductId(next);
                const nextId = Number(next);
                if (nextId > 0 && warehouseId) {
                  const allowed = new Set(
                    stockLevels
                      .filter((level) => level.productId === nextId)
                      .map((level) => level.warehouseId),
                  );
                  if (allowed.size > 0 && !allowed.has(Number(warehouseId))) {
                    setWarehouseId("");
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

          <div>
            <label
              htmlFor="correction-warehouse"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Entrepôt *
            </label>
            <select
              id="correction-warehouse"
              value={warehouseId}
              onChange={(event) => {
                const next = event.target.value;
                setWarehouseId(next);
                const nextId = Number(next);
                if (nextId > 0 && productId) {
                  const allowed = new Set(
                    stockLevels
                      .filter((level) => level.warehouseId === nextId)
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

          <div>
            <label
              htmlFor="correction-quantity"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Quantité *
            </label>
            <input
              id="correction-quantity"
              type="number"
              min="1"
              step="1"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="correction-reason"
              className="mb-2 block text-sm font-medium text-[#343b60]"
            >
              Raison (facultatif)
            </label>
            <input
              id="correction-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="Ex. : écart d'inventaire, produit endommagé..."
              maxLength={500}
              className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
            />
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4">
          <p className="text-sm font-medium text-[#343b60]">
            <SlidersHorizontal size={16} className="mr-2 inline" />
            Impact sur le stock
          </p>
          <p className="mt-1 text-sm text-[#6b7194]">
            {mode === "ADD"
              ? "La correction ajoute la quantité saisie au stock de l'entrepôt."
              : "La correction retire la quantité saisie du stock de l'entrepôt."}
          </p>
        </div>

        {formError && (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {formError}
          </p>
        )}

        <div className="mt-8 flex flex-wrap gap-3 border-t border-[#e9ebf5] pt-6">
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-xl bg-[#6d5ef0] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {mutation.isPending ? "Enregistrement..." : "Enregistrer la correction"}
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
        * Champs obligatoires. Une correction de sortie ne peut pas dépasser le stock disponible.
      </p>
    </div>
  );
}

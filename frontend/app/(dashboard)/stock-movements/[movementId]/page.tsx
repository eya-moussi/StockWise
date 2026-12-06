
"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Package,
  RotateCcw,
} from "lucide-react";

import { stockMovementsService } from "@/services/stock-movements";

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

function InfoCard({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
        {label}
      </p>
      <div className="mt-2 text-base font-semibold text-[#0f1535]">
        {children}
      </div>
    </div>
  );
}

export default function StockMovementDetailsPage() {
  const params = useParams();
  const movementId = Number(params.movementId);

  const { data: movement, isLoading, isError } = useQuery({
    queryKey: ["stock-movement", movementId],
    queryFn: () => stockMovementsService.getOne(movementId),
    enabled: Number.isInteger(movementId) && movementId > 0,
  });

  return (
    <div className="mx-auto max-w-4xl">
      <Link
        href="/stock-movements"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#6b7194] transition hover:text-[#6d5ef0]"
      >
        <ArrowLeft size={17} />
        Retour à l&apos;historique
      </Link>

      {isLoading ? (
        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-8 shadow-sm">
          <div className="h-6 w-52 animate-pulse rounded bg-[#eef0f7]" />
          <div className="mt-4 h-4 w-72 animate-pulse rounded bg-[#eef0f7]" />
        </div>
      ) : isError || !movement ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Impossible de charger ce mouvement.
        </div>
      ) : (
        <>
          <div className="mb-8">
            <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
              <Package size={17} />
              Gestion du stock
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-2xl font-bold tracking-tight text-[#0f1535] sm:text-3xl">
                {movement.reference}
              </h1>
              <span className="rounded-full bg-[#f3f4fb] px-3 py-1 text-xs font-semibold text-[#6b7194]">
                #{movement.id}
              </span>
              <span
                className={`inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-xs font-semibold ${getMovementStyle(movement.type)}`}
              >
                {getMovementIcon(movement.type)}
                {movementLabels[movement.type] ?? movement.type}
              </span>
            </div>

            <p className="mt-2 text-sm text-[#6b7194]">
              Détail complet du mouvement de stock.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <InfoCard label="Sens">
              <span
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-sm font-semibold ${
                  movement.direction === "IN"
                    ? "bg-green-50 text-green-700"
                    : "bg-red-50 text-red-700"
                }`}
              >
                {movement.direction === "IN" ? (
                  <ArrowDownLeft size={14} />
                ) : (
                  <ArrowUpRight size={14} />
                )}
                {movement.direction === "IN" ? "Entrée" : "Sortie"}
              </span>
            </InfoCard>

            <InfoCard label="Quantité">
              <span
                className={
                  movement.direction === "IN"
                    ? "text-green-700"
                    : "text-red-700"
                }
              >
                {movement.quantity}
              </span>
            </InfoCard>

            <InfoCard label="Produit">
              {movement.product?.name ?? "—"}
              {movement.product?.reference ? (
                <p className="mt-1 font-mono text-xs font-normal text-[#9298b4]">
                  {movement.product.reference}
                </p>
              ) : null}
            </InfoCard>

            <InfoCard label="Entrepôt">
              {movement.warehouse?.name ?? "—"}
            </InfoCard>

            <InfoCard label="Emplacement">
              {movement.location
                ? `${movement.location.code} — ${movement.location.name}`
                : "—"}
            </InfoCard>

            <InfoCard label="Référence externe">
              {movement.externalReference ?? "—"}
            </InfoCard>

            <InfoCard label="Date">
              {new Date(movement.createdAt).toLocaleString("fr-FR", {
                dateStyle: "long",
                timeStyle: "short",
              })}
            </InfoCard>

            <InfoCard label="Créé par">
              {movement.createdById ? `Utilisateur #${movement.createdById}` : "—"}
            </InfoCard>

            {movement.reason ? (
              <div className="sm:col-span-2">
                <InfoCard label="Motif">
                  <span className="font-normal text-[#343b60]">
                    {movement.reason}
                  </span>
                </InfoCard>
              </div>
            ) : null}

            {movement.relatedMovementId ? (
              <div className="sm:col-span-2">
                <InfoCard label="Mouvement lié">
                  <Link
                    href={`/stock-movements/${movement.relatedMovementId}`}
                    className="text-[#6d5ef0] hover:underline"
                  >
                    Voir le mouvement #{movement.relatedMovementId}
                  </Link>
                </InfoCard>
              </div>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { getInventoryCount, validateInventoryCount } from "@/lib/api";
import RoleGate from "@/components/RoleGate";
import InventoryCountLines, {
  type InventoryCountLine,
} from "@/components/inventory-counts/InventoryCountLines";
import DiscrepancyReport from "@/components/inventory-counts/DiscrepancyReport";

interface InventoryCount {
  id: number;
  warehouseId: number;
  status: string;
  createdAt: string;
  validatedAt: string | null;
  warehouse?: {
    id: number;
    name: string;
  } | null;
  lines: InventoryCountLine[];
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

function formatDate(value: string | null): string {
  if (!value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return date.toLocaleDateString("fr-FR", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

function differenceClass(difference: number): string {
  if (difference > 0) {
    return "text-amber-600";
  }

  if (difference < 0) {
    return "text-red-600";
  }

  return "text-emerald-600";
}

function formatDifference(difference: number): string {
  if (difference > 0) {
    return `+${difference}`;
  }

  return String(difference);
}

export default function InventoryCountDetailsPage() {
  const params = useParams();
  const rawId = Array.isArray(params.id) ? params.id[0] : params.id;
  const countId = Number(rawId);
  const hasValidId = Number.isInteger(countId) && countId > 0;

  const [count, setCount] = useState<InventoryCount | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [validating, setValidating] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const load = useCallback(
    async (showSkeleton = false) => {
      if (!hasValidId) {
        setLoading(false);
        setLoadError("Cette référence d’inventaire est invalide.");
        return;
      }

      if (showSkeleton) {
        setLoading(true);
      }

      try {
        const data = await getInventoryCount(countId);
        setCount(data as InventoryCount);
        setLoadError("");
      } catch (error) {
        console.error("Échec du chargement de l’inventaire :", error);
        setLoadError(
          "Impossible de charger cet inventaire. Veuillez réessayer.",
        );

        if (showSkeleton) {
          setCount(null);
        }
      } finally {
        if (showSkeleton) {
          setLoading(false);
        }
      }
    },
    [countId, hasValidId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(true);
  }, [load]);

  const refresh = useCallback(async () => {
    await load(false);
  }, [load]);

  async function confirmValidation() {
    setActionError("");
    setActionSuccess("");
    setValidating(true);

    try {
      await validateInventoryCount(countId);
      setConfirming(false);
      await load(false);
      setActionSuccess(
        "Inventaire validé. Les corrections de stock ont été appliquées.",
      );
    } catch (error) {
      console.error("VALIDATE INVENTORY COUNT ERROR:", error);
      setActionError(
        getErrorMessage(
          error,
          "Impossible de valider cet inventaire. Veuillez réessayer.",
        ),
      );
    } finally {
      setValidating(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-8 shadow-sm">
          <div className="h-6 w-52 animate-pulse rounded bg-[#eef0f7]" />
          <div className="mt-4 h-4 w-72 animate-pulse rounded bg-[#eef0f7]" />
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <div className="h-24 animate-pulse rounded-xl bg-[#eef0f7]" />
            <div className="h-24 animate-pulse rounded-xl bg-[#eef0f7]" />
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !count) {
    return (
      <div className="mx-auto max-w-6xl">
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          <div className="flex items-start gap-3">
            <AlertCircle size={20} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">
                {loadError || "Inventaire indisponible."}
              </p>
              <p className="mt-1">
                L’inventaire n’a pas pu être affiché. Vérifiez vos accès et
                votre connexion.
              </p>

              <div className="mt-4 flex flex-wrap gap-2">
                {hasValidId && (
                  <button
                    type="button"
                    className="inline-flex items-center gap-2 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                    onClick={() => {
                      void load(true);
                    }}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    Réessayer
                  </button>
                )}

                <Link
                  href="/inventory-counts"
                  className="rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100"
                >
                  Retour aux inventaires
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isValidated = count.status === "VALIDATED";
  const discrepancyLines = count.lines.filter(
    (line) => line.discrepancy !== 0,
  );
  const missingJustifications = discrepancyLines.filter(
    (line) => !line.justification?.trim(),
  );
  const netDifference = count.lines.reduce(
    (total, line) => total + line.discrepancy,
    0,
  );
  const warehouseName = count.warehouse?.name ?? "Entrepôt inconnu";

  return (
    <div className="mx-auto max-w-6xl">
      <Link
        href="/inventory-counts"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#6b7194] transition hover:text-[#6d5ef0]"
      >
        ← Retour aux inventaires
      </Link>

      <div className="mb-8">
        <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
          <ClipboardList size={17} />
          Revue de l’inventaire
        </div>

        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
              Inventaire
            </h1>

            <p className="mt-2 text-sm text-[#6b7194]">
              Vérifiez les quantités comptées, les écarts et les justifications
              pour {warehouseName}.
            </p>
          </div>

          <span
            className={`inline-flex w-fit items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ${
              isValidated
                ? "bg-emerald-50 text-emerald-600"
                : "bg-amber-50 text-amber-600"
            }`}
          >
            {isValidated ? <ShieldCheck size={14} /> : null}
            {isValidated ? "Validé" : "Brouillon"}
          </span>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Entrepôt
          </p>
          <p className="mt-2 text-base font-semibold text-[#0f1535]">
            {warehouseName}
          </p>
        </div>

        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Produits comptés
          </p>
          <p className="mt-2 text-base font-semibold text-[#0f1535]">
            {count.lines.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Écarts
          </p>
          <p
            className={`mt-2 text-base font-semibold ${
              discrepancyLines.length > 0
                ? "text-amber-600"
                : "text-emerald-600"
            }`}
          >
            {discrepancyLines.length}
          </p>
        </div>

        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Écart net
          </p>
          <p
            className={`mt-2 text-base font-semibold ${differenceClass(
              netDifference,
            )}`}
          >
            {formatDifference(netDifference)}
          </p>
        </div>
      </div>

      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Créé le
          </p>
          <p className="mt-2 text-base font-semibold text-[#0f1535]">
            {formatDate(count.createdAt)}
          </p>
        </div>

        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9298b4]">
            Validé le
          </p>
          <p className="mt-2 text-base font-semibold text-[#0f1535]">
            {isValidated ? formatDate(count.validatedAt) : "Pas encore validé"}
          </p>
        </div>
      </div>

      {isValidated && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-700">
          <ShieldCheck size={18} className="mt-0.5 shrink-0" />
          <p>
            Cet inventaire est validé et en lecture seule pour tous les rôles.
            Les corrections de stock ont déjà été appliquées.
          </p>
        </div>
      )}

      {!isValidated && missingJustifications.length > 0 && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>
            {missingJustifications.length === 1
              ? "1 écart nécessite encore"
              : `${missingJustifications.length} écarts nécessitent encore`}{" "}
            une justification claire avant de pouvoir valider l’inventaire.
          </p>
        </div>
      )}

      {actionSuccess && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-700">
          <CheckCircle2 size={18} className="mt-0.5 shrink-0" />
          <p>{actionSuccess}</p>
        </div>
      )}

      {actionError && (
        <div className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          <AlertCircle size={18} className="mt-0.5 shrink-0" />
          <p>{actionError}</p>
        </div>
      )}

      {!isValidated && (
        <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
          <div className="mb-6 rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
          {confirming ? (
            <div>
              <h2 className="text-sm font-semibold text-[#0f1535]">
                Confirmer la validation
              </h2>
              <p className="mt-1 text-sm text-[#6b7194]">
                Cela validera l’inventaire et appliquera{" "}
                {discrepancyLines.length === 1
                  ? "1 correction de stock"
                  : `${discrepancyLines.length} corrections de stock`} à {warehouseName}.
                Cette action est irréversible.
              </p>

              <div className="mt-4 flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={validating || missingJustifications.length > 0}
                  className="rounded-xl bg-[#6d5ef0] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => {
                    void confirmValidation();
                  }}
                >
                  {validating ? "Validation..." : "Confirmer et valider"}
                </button>

                <button
                  type="button"
                  disabled={validating}
                  className="rounded-xl border border-[#e9ebf5] px-5 py-2.5 text-sm font-medium text-[#343b60] transition hover:bg-[#f3f4fb] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => setConfirming(false)}
                >
                  Annuler
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-[#0f1535]">
                  Prêt à valider ?
                </h2>
                <p className="mt-1 text-sm text-[#6b7194]">
                  Vérifiez chaque ligne et sa justification avant d’appliquer les
                  corrections de stock.
                </p>
              </div>

              <button
                type="button"
                disabled={
                  validating || missingJustifications.length > 0
                }
                className="rounded-xl bg-[#6d5ef0] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
                onClick={() => {
                  setActionError("");
                  setActionSuccess("");
                  setConfirming(true);
                }}
              >
                Valider l’inventaire
              </button>
            </div>
          )}
        </div>
        </RoleGate>
      )}

      <div className="mb-6 overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
        <div className="border-b border-[#e9ebf5] px-6 py-5">
          <h2 className="text-lg font-semibold text-[#0f1535]">
            Lignes d’inventaire
          </h2>
          <p className="mt-1 text-sm text-[#6b7194]">
            Produits et quantités enregistrés lors de l’inventaire.
          </p>
        </div>

        <div className="p-6">
          <InventoryCountLines
            lines={count.lines}
            refresh={refresh}
            readOnly={isValidated || validating}
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
        <div className="border-b border-[#e9ebf5] px-6 py-5">
          <h2 className="text-lg font-semibold text-[#0f1535]">
            Rapport des écarts
          </h2>
          <p className="mt-1 text-sm text-[#6b7194]">
            Différences entre le stock théorique et le stock compté.
          </p>
        </div>

        <div className="p-6">
          <DiscrepancyReport lines={count.lines} />
        </div>
      </div>
    </div>
  );
}

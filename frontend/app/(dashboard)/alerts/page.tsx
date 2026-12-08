"use client";

import { useState, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  CheckCircle2,
  Clock3,
  ShieldAlert,
  XCircle,
} from "lucide-react";

import {
  getServerUserIdSnapshot,
  getServerUserRoleSnapshot,
  getUserIdSnapshot,
  getUserRoleSnapshot,
  subscribeToAuthChanges,
} from "@/lib/auth";
import {
  alertsService,
  type Alert,
  type AlertFilters,
  type AlertStatus,
  type ReviewStatus,
} from "@/services/alerts";
import Pagination from "@/components/Pagination";
import { productsService } from "@/services/products";
import { getMovementLabel } from "@/lib/movement-labels";

const PAGE_SIZE = 10;

const statusLabels: Record<AlertStatus, string> = {
  TO_VERIFY: "À vérifier",
  CONFIRMED: "Confirmée",
  NORMAL: "Normale",
};

function statusClass(status: AlertStatus) {
  switch (status) {
    case "TO_VERIFY":
      return "bg-amber-50 text-amber-700";
    case "CONFIRMED":
      return "bg-red-50 text-red-600";
    default:
      return "bg-emerald-50 text-emerald-600";
  }
}

function formatDate(value: string | null) {
  if (!value) {
    return "—";
  }

  return new Date(value).toLocaleString("fr-FR");
}

function formatScore(value: number) {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

export default function AlertsPage() {
  const role = useSyncExternalStore(
    subscribeToAuthChanges,
    getUserRoleSnapshot,
    getServerUserRoleSnapshot
  );
  const userId = useSyncExternalStore(
    subscribeToAuthChanges,
    getUserIdSnapshot,
    getServerUserIdSnapshot
  );

  const [status, setStatus] = useState<AlertStatus | "">("");
  const [productId, setProductId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [comments, setComments] = useState<Record<number, string>>({});
  const [page, setPage] = useState(1);

  const queryClient = useQueryClient();
  const parsedProductId = Number(productId);

  const filters: AlertFilters = {
    status: status || undefined,
    productId:
      productId && Number.isInteger(parsedProductId) && parsedProductId > 0
        ? parsedProductId
        : undefined,
    from: from || undefined,
    to: to || undefined,
  };

  const { data: alerts = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["alerts", filters],
    queryFn: () => alertsService.getAll(filters),
  });

  const { data: productsData } = useQuery({
    queryKey: ["products"],
    queryFn: () => productsService.getAll({ limit: 100 }),
  });
  const products = productsData?.data ?? [];

  const totalPages = Math.max(1, Math.ceil(alerts.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedAlerts = alerts.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const reviewMutation = useMutation({
    mutationFn: ({
      id,
      data,
    }: {
      id: number;
      data: { status: ReviewStatus; comment: string };
    }) => alertsService.review(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["alerts"] });
    },
  });

  const canReview = role === "ADMIN" || role === "STOCK_MANAGER";

  function submitReview(id: number, decision: ReviewStatus) {
    const comment = (comments[id] ?? "").trim();

    if (!comment) {
      return;
    }

    reviewMutation.mutate({ id, data: { status: decision, comment } });
  }

  function clearFilters() {
    setStatus("");
    setProductId("");
    setFrom("");
    setTo("");
    setPage(1);
  }

  const fieldClass =
    "w-full rounded-xl border border-[#e6e8eb] bg-[#fafaff] px-3 py-2.5 text-sm text-[#17212b] transition placeholder:text-[#9298b4] focus:border-[#1f5f5b] focus:outline-none focus-visible:outline-2 focus-visible:outline-[#1f5f5b]";

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#17212b]">
          Alertes d&apos;anomalies
        </h1>

        <p className="mt-2 text-sm text-[#5f6b76]">
          Mouvements signalés par le modèle, avec leur score et l&apos;historique
          du produit concerné.
        </p>
      </div>

      <div className="mb-6 rounded-2xl border border-[#e6e8eb] bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label
              htmlFor="alert-filter-status"
              className="mb-1.5 block text-sm text-[#2f3b46]"
            >
              Statut
            </label>
            <select
              id="alert-filter-status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value as AlertStatus | "");
                setPage(1);
              }}
              className={fieldClass}
            >
              <option value="">Tous</option>
              <option value="TO_VERIFY">À vérifier</option>
              <option value="CONFIRMED">Confirmée</option>
              <option value="NORMAL">Normale</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="alert-filter-product-id"
              className="mb-1.5 block text-sm text-[#2f3b46]"
            >
              Produit
            </label>
            <select
              id="alert-filter-product-id"
              value={productId}
              onChange={(event) => {
                setProductId(event.target.value);
                setPage(1);
              }}
              className={fieldClass}
            >
              <option value="">Tous les produits</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>
                  {product.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="alert-filter-from"
              className="mb-1.5 block text-sm text-[#2f3b46]"
            >
              Depuis
            </label>
            <input
              id="alert-filter-from"
              type="datetime-local"
              value={from}
              onChange={(event) => {
                setFrom(event.target.value);
                setPage(1);
              }}
              className={fieldClass}
            />
          </div>

          <div>
            <label
              htmlFor="alert-filter-to"
              className="mb-1.5 block text-sm text-[#2f3b46]"
            >
              Jusqu&apos;au
            </label>
            <input
              id="alert-filter-to"
              type="datetime-local"
              value={to}
              onChange={(event) => {
                setTo(event.target.value);
                setPage(1);
              }}
              className={fieldClass}
            />
          </div>
        </div>

        <div className="mt-5">
          <button
            onClick={clearFilters}
            className="rounded-xl border border-[#e6e8eb] px-4 py-2.5 text-sm font-medium text-[#2f3b46] transition hover:bg-[#f6f7f8]"
          >
            Effacer les filtres
          </button>
        </div>
      </div>

      {isLoading ? (
        <div role="status" aria-label="Chargement des alertes" className="space-y-5">
          {Array.from({ length: 5 }, (_, index) => (
            <article
              key={index}
              className="rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm"
            >
              <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <div className="h-6 w-24 rounded-full bg-[#eef0f7] motion-safe:animate-pulse" />
                    <div className="h-3 w-20 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                  </div>

                  <div className="h-5 w-72 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                  <div className="mt-2 h-3 w-56 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                </div>

                <div className="rounded-xl bg-[#fbfbfa] px-4 py-3">
                  <div className="h-5 w-36 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                {Array.from({ length: 3 }, (_, column) => (
                  <div key={column}>
                    <div className="h-3 w-16 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                    <div className="mt-2 h-4 w-32 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                  </div>
                ))}
              </div>

              <div className="mt-5 h-11 rounded-xl border border-[#e6e8eb]" />
            </article>
          ))}
          <span className="sr-only">Chargement des alertes...</span>
        </div>
      ) : isError ? (
        <div
          role="alert"
          className="rounded-2xl border border-red-100 bg-red-50 p-6 text-sm text-red-600 shadow-sm"
        >
          <p>
            Impossible de charger les alertes. Vérifiez la connexion au backend
            et votre authentification.
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 font-medium text-red-600 transition-colors hover:bg-red-100"
          >
            Réessayer
          </button>
        </div>
      ) : alerts.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d9dcef] bg-white p-12 text-center">
          <CheckCircle2 size={32} className="mx-auto mb-3 text-[#9298b4]" />
          <p className="text-sm text-[#5f6b76]">Aucune alerte trouvée.</p>
        </div>
      ) : (
        <div className="space-y-5">
          {paginatedAlerts.map((alert: Alert) => (
            <article
              key={alert.id}
              className="rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm"
            >
              <div className="mb-5 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${statusClass(
                        alert.status
                      )}`}
                    >
                      {statusLabels[alert.status]}
                    </span>
                    <span className="text-xs text-[#9298b4]">
                      Alerte #{alert.id}
                    </span>
                  </div>

                  <h2 className="text-lg font-semibold text-[#17212b]">
                    {alert.movement.product.name} —{" "}
                    {getMovementLabel(alert.movement.type)} de {alert.movement.quantity}
                  </h2>

                  <p className="mt-1 text-sm text-[#5f6b76]">
                    {alert.movement.warehouse.name} · Détectée le{" "}
                    {formatDate(alert.createdAt)}
                  </p>
                </div>

                <div className="rounded-xl bg-[#fbfbfa] px-4 py-3 text-right">
                  <p className="text-lg font-bold text-[#17212b]">
                    Score {formatScore(alert.score)} (seuil {formatScore(alert.threshold)})
                  </p>
                </div>
              </div>

              <div className="grid gap-4 text-sm text-[#2f3b46] md:grid-cols-3">
                <div>
                  <p className="text-xs text-[#9298b4]">Produit</p>
                  <p className="font-medium">
                    {alert.movement.product.reference}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#9298b4]">Auteur du mouvement</p>
                  <p className="font-medium">
                    {alert.movement.createdBy?.fullName ?? "—"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#9298b4]">Traité par</p>
                  <p className="font-medium">
                    {alert.processedBy?.fullName ?? "—"} ·{" "}
                    {formatDate(alert.processedAt)}
                  </p>
                </div>
              </div>

              {alert.comment ? (
                <div className="mt-4 rounded-xl bg-[#fafaff] p-4 text-sm text-[#2f3b46]">
                  <p className="mb-1 text-xs text-[#9298b4]">Commentaire</p>
                  {alert.comment}
                </div>
              ) : null}

              <details className="mt-5 rounded-xl border border-[#e6e8eb]">
                <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium text-[#2f3b46]">
                  <ArrowLeftRight size={17} />
                  Historique du produit (
                  {alert.movement.product.stockMovements.length} mouvements)
                </summary>

                <div className="border-t border-[#e6e8eb] px-4 py-3">
                  {alert.movement.product.stockMovements.length === 0 ? (
                    <p className="text-sm text-[#9298b4]">
                      Aucun historique disponible.
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {alert.movement.product.stockMovements.map((movement) => (
                        <li
                          key={movement.id}
                          className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#5f6b76]"
                        >
                          <span className="font-medium text-[#2f3b46]">
                            {getMovementLabel(movement.type)} · {movement.quantity}
                          </span>
                          <span>
                            {movement.warehouse.name} ·{" "}
                            {formatDate(movement.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>

              {alert.status === "TO_VERIFY" && canReview ? (
                userId !== null &&
                alert.movement.createdById === userId ? (
                  <div className="mt-5 rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-amber-700">
                    <p className="flex items-center gap-2 font-medium">
                      <ShieldAlert size={16} />
                      Validation impossible
                    </p>
                    <p className="mt-1">
                      Vous ne pouvez pas traiter une alerte liée à un mouvement
                      que vous avez créé. Un autre administrateur ou
                      gestionnaire doit la traiter.
                    </p>
                  </div>
                ) : (
                  <div className="mt-5 border-t border-[#e6e8eb] pt-5">
                    <label
                      htmlFor={`alert-comment-${alert.id}`}
                      className="mb-1.5 block text-sm text-[#2f3b46]"
                    >
                      Commentaire d&apos;examen
                    </label>
                    <textarea
                      id={`alert-comment-${alert.id}`}
                      rows={2}
                      maxLength={1000}
                      placeholder="Expliquez votre décision"
                      value={comments[alert.id] ?? ""}
                      onChange={(event) =>
                        setComments((current) => ({
                          ...current,
                          [alert.id]: event.target.value,
                        }))
                      }
                      className={fieldClass}
                    />

                    <div className="mt-3 flex flex-wrap gap-3">
                      <button
                        onClick={() => submitReview(alert.id, "CONFIRMED")}
                        disabled={
                          !(comments[alert.id] ?? "").trim() ||
                          reviewMutation.isPending
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-red-50 px-4 py-2.5 text-sm font-semibold text-red-600 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <XCircle size={16} />
                        Confirmer l&apos;anomalie
                      </button>

                      <button
                        onClick={() => submitReview(alert.id, "NORMAL")}
                        disabled={
                          !(comments[alert.id] ?? "").trim() ||
                          reviewMutation.isPending
                        }
                        className="inline-flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-600 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 size={16} />
                        Classer comme normale
                      </button>
                    </div>

                    {reviewMutation.isError &&
                    reviewMutation.variables?.id === alert.id ? (
                      <p className="mt-3 flex items-center gap-2 text-sm text-red-600">
                        <Clock3 size={15} />
                        La décision n&apos;a pas pu être enregistrée.
                      </p>
                    ) : null}
                  </div>
                )
              ) : null}
            </article>
          ))}

          <Pagination
            page={currentPage}
            totalPages={totalPages}
            totalItems={alerts.length}
            itemLabel="alerte(s)"
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  );
}

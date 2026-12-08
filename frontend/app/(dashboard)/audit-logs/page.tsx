"use client";

import { useCallback, useEffect, useState } from "react";
import { ScrollText } from "lucide-react";
import api from "@/lib/api";
import Pagination from "@/components/Pagination";

const PAGE_SIZE = 10;

interface AuditLog {
  id: number;
  action: string;
  entity: string;
  entityId: number | null;
  userId: number | null;
  userEmail: string | null;
  createdAt: string;
}

interface AuditLogParams {
  action?: string;
  entity?: string;
  userId?: string;
  from?: string;
  to?: string;
}

function getActionStyle(action: string) {
  switch (action) {
    case "GET":
      return "bg-blue-50 text-blue-600";
    case "POST":
      return "bg-emerald-50 text-emerald-600";
    case "PATCH":
      return "bg-amber-50 text-amber-600";
    case "DELETE":
      return "bg-red-50 text-red-600";
    default:
      return "bg-[#f0f1f8] text-[#6b7194]";
  }
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const [action, setAction] = useState("");
  const [entity, setEntity] = useState("");
  const [userId, setUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);

  const loadLogs = useCallback(async () => {
    try {
      setError(false);
      setLoading(true);

      const params: AuditLogParams = {};

      if (action) params.action = action;
      if (entity) params.entity = entity;
      if (userId) params.userId = userId;
      if (from) params.from = from;
      if (to) params.to = to;

      const response = await api.get<AuditLog[]>("/audit-logs", {
        params,
      });

      setLogs(response.data);
      setPage(1);
    } catch (requestError) {
      console.error("Failed to load audit logs:", requestError);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [action, entity, userId, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadLogs();
  }, [loadLogs]);

  function clearFilters() {
    setAction("");
    setEntity("");
    setUserId("");
    setFrom("");
    setTo("");
  }

  const fieldClass =
    "w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-3 py-2.5 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] transition placeholder:text-[#9298b4] focus:border-[#6d5ef0] focus-visible:outline-2 focus-visible:outline-[#6d5ef0]";

  const totalPages = Math.max(1, Math.ceil(logs.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedLogs = logs.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-8">
        <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
          <ScrollText size={17} />
          Activité du système
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Journaux d’audit
        </h1>

        <p className="mt-2 text-sm text-[#6b7194]">
          Consultez les actions du système et l’activité des utilisateurs.
        </p>
      </div>

      <div className="mb-6 rounded-2xl border border-[#e9ebf5] bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-[#0f1535]">Filtres</h2>
          <span className="text-sm text-[#9298b4]">
            {logs.length} résultat{logs.length === 1 ? "" : "s"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="audit-action" className="mb-1.5 block text-sm text-[#343b60]">
              Action
            </label>

            <select
              id="audit-action"
              value={action}
              onChange={(e) => setAction(e.target.value)}
              className={fieldClass}
            >
              <option value="">Toutes les actions</option>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PATCH">PATCH</option>
              <option value="DELETE">DELETE</option>
            </select>
          </div>

          <div>
            <label htmlFor="audit-entity" className="mb-1.5 block text-sm text-[#343b60]">
              Entité
            </label>

            <input
              id="audit-entity"
              type="text"
              placeholder="inventory-counts"
              value={entity}
              onChange={(e) => setEntity(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="audit-user" className="mb-1.5 block text-sm text-[#343b60]">
              ID utilisateur
            </label>

            <input
              id="audit-user"
              type="number"
              placeholder="1"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="audit-from" className="mb-1.5 block text-sm text-[#343b60]">
              Du
            </label>

            <input
              id="audit-from"
              type="datetime-local"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="audit-to" className="mb-1.5 block text-sm text-[#343b60]">
              Au
            </label>

            <input
              id="audit-to"
              type="datetime-local"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className={fieldClass}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-3">
          <button
            onClick={loadLogs}
            className="rounded-xl bg-[#6d5ef0] px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0]"
          >
            Appliquer les filtres
          </button>

          <button
            onClick={clearFilters}
            className="rounded-xl border border-[#e9ebf5] px-4 py-2.5 text-sm font-medium text-[#343b60] transition hover:bg-[#f3f4fb]"
          >
            Réinitialiser
          </button>
        </div>
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#e9ebf5] bg-white p-6 text-sm text-[#6b7194] shadow-sm">
          Chargement des journaux d’audit…
        </div>
      ) : error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          <p>Impossible de charger les journaux d&apos;audit.</p>
          <button
            type="button"
            onClick={loadLogs}
            className="mt-4 rounded-xl border border-red-200 bg-white px-4 py-2 font-medium text-red-700 transition-colors hover:bg-red-100"
          >
            Réessayer
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d9dcef] bg-white p-12 text-center">
          <ScrollText size={32} className="mx-auto mb-3 text-[#9298b4]" />
          <p className="text-sm text-[#6b7194]">Aucun journal d’audit trouvé.</p>
          <p className="mt-2 text-sm text-[#9298b4]">
            Essayez de modifier ou de réinitialiser les filtres.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px]">
              <thead className="bg-[#f8f8fd]">
                <tr className="border-b border-[#e9ebf5] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
                  <th className="px-6 py-4">Action</th>
                  <th className="px-6 py-4">Entité</th>
                  <th className="px-6 py-4">ID entité</th>
                  <th className="px-6 py-4">Utilisateur</th>
                  <th className="px-6 py-4">Date</th>
                </tr>
              </thead>

              <tbody>
                {paginatedLogs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-[#f0f1f8] last:border-0 hover:bg-[#fafaff]"
                  >
                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${getActionStyle(
                          log.action
                        )}`}
                      >
                        {log.action}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-sm font-semibold text-[#0f1535]">
                      {log.entity}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#6b7194]">
                      {log.entityId ?? "—"}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#6b7194]">
                      {log.userEmail ?? "—"}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#6b7194]">
                      {new Date(log.createdAt).toLocaleString("fr-FR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {logs.length > 0 && (
        <Pagination
          page={currentPage}
          totalPages={totalPages}
          totalItems={logs.length}
          itemLabel="entrée(s)"
          onPageChange={setPage}
        />
      )}
    </div>
  );
}


"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";

import { locationsService, Location } from "@/services/locations";
import { warehousesService } from "@/services/warehouses";
import RoleGate from "@/components/RoleGate";
import Pagination from "@/components/Pagination";
import {
  getServerUserRoleSnapshot,
  getUserRoleSnapshot,
  subscribeToAuthChanges,
} from "@/lib/auth";

const PAGE_SIZE = 10;

type LocationForm = {
  code: string;
  name: string;
  description: string;
};

const emptyForm: LocationForm = {
  code: "",
  name: "",
  description: "",
};

export default function LocationsPage() {
  const params = useParams();
  const warehouseId = Number(params.warehouseId);
  const queryClient = useQueryClient();
  const role = useSyncExternalStore(
    subscribeToAuthChanges,
    getUserRoleSnapshot,
    getServerUserRoleSnapshot,
  );
  const showActions = role === "ADMIN" || role === "STOCK_MANAGER";

  const [form, setForm] = useState<LocationForm>(emptyForm);
  const [editingLocation, setEditingLocation] = useState<Location | null>(null);
  const [formError, setFormError] = useState("");
  const [pageError, setPageError] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const isValidWarehouseId =
    Number.isInteger(warehouseId) && warehouseId > 0;

  const { data: warehouse } = useQuery({
    queryKey: ["warehouse", warehouseId],
    queryFn: () => warehousesService.getOne(warehouseId),
    enabled: isValidWarehouseId,
  });

  const {
    data: locations = [],
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["locations", warehouseId],
    queryFn: () => locationsService.getAll(warehouseId),
    enabled: isValidWarehouseId,
  });

  const totalPages = Math.max(1, Math.ceil(locations.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedLocations = locations.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function resetForm() {
    setEditingLocation(null);
    setForm(emptyForm);
    setFormError("");
  }

  function openEdit(location: Location) {
    setEditingLocation(location);
    setForm({
      code: location.code,
      name: location.name,
      description: location.description ?? "",
    });
    setFormError("");
    setPageError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const code = form.code.trim();
    const name = form.name.trim();
    const description = form.description.trim();

    if (!code || !name) {
      setFormError("Le code et le nom de l'emplacement sont obligatoires.");
      return;
    }

    try {
      setSaving(true);
      setFormError("");

      const payload = {
        code,
        name,
        ...(description ? { description } : {}),
      };

      if (editingLocation) {
        await locationsService.update(warehouseId, editingLocation.id, payload);
      } else {
        await locationsService.create(warehouseId, payload);
      }

      await queryClient.invalidateQueries({
        queryKey: ["locations", warehouseId],
      });

      resetForm();
    } catch (error) {
      console.error("Erreur enregistrement emplacement :", error);
      setFormError(
        "Enregistrement impossible. Le code est peut-être déjà utilisé dans cet entrepôt, ou vos droits sont insuffisants.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(location: Location) {
    const confirmed = window.confirm(
      `Voulez-vous vraiment supprimer l'emplacement « ${location.code} — ${location.name} » ?`,
    );

    if (!confirmed) return;

    try {
      setDeletingId(location.id);
      setPageError("");

      await locationsService.remove(warehouseId, location.id);

      await queryClient.invalidateQueries({
        queryKey: ["locations", warehouseId],
      });
    } catch (error) {
      console.error("Erreur suppression emplacement :", error);
      setPageError(
        "Suppression impossible. Cet emplacement est peut-être utilisé par des mouvements de stock, ou vos droits sont insuffisants.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <Link
        href="/warehouses"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-[#6b7194] transition hover:text-[#6d5ef0]"
      >
        <ArrowLeft size={17} />
        Retour aux entrepôts
      </Link>

      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Emplacements
        </h1>

        <p className="mt-2 text-sm text-[#6b7194]">
          {warehouse
            ? `Gérez les emplacements de stockage de l'entrepôt « ${warehouse.name} ».`
            : "Gérez les emplacements de stockage de cet entrepôt."}
        </p>
      </div>

      {/* Formulaire */}
      <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
        <form
          onSubmit={handleSubmit}
          className="mb-6 rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm"
        >
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#0f1535]">
                {editingLocation
                  ? "Modifier l'emplacement"
                  : "Ajouter un emplacement"}
              </h2>
              <p className="mt-1 text-sm text-[#6b7194]">
                Le code doit être unique au sein de l&apos;entrepôt.
              </p>
            </div>

            {editingLocation && (
              <button
                type="button"
                onClick={resetForm}
                aria-label="Annuler la modification"
                className="rounded-lg p-2 text-[#6b7194] hover:bg-[#f3f4fb]"
              >
                <X size={20} aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="location-code"
                className="mb-2 block text-sm font-medium text-[#343b60]"
              >
                Code *
              </label>
              <input
                id="location-code"
                value={form.code}
                onChange={(event) =>
                  setForm({ ...form, code: event.target.value })
                }
                placeholder="Ex. : A-01"
                maxLength={30}
                className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
                required
              />
            </div>

            <div>
              <label
                htmlFor="location-name"
                className="mb-2 block text-sm font-medium text-[#343b60]"
              >
                Nom *
              </label>
              <input
                id="location-name"
                value={form.name}
                onChange={(event) =>
                  setForm({ ...form, name: event.target.value })
                }
                placeholder="Ex. : Allée A - Rangée 01"
                maxLength={100}
                className="w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="location-description"
                className="mb-2 block text-sm font-medium text-[#343b60]"
              >
                Description (facultative)
              </label>
              <textarea
                id="location-description"
                value={form.description}
                onChange={(event) =>
                  setForm({ ...form, description: event.target.value })
                }
                placeholder="Précisions sur cet emplacement..."
                maxLength={500}
                rows={2}
                className="w-full resize-y rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] focus:border-[#6d5ef0]"
              />
            </div>
          </div>

          {formError && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {formError}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3 border-t border-[#e9ebf5] pt-5">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#6d5ef0] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#5b4ce0] disabled:opacity-50"
            >
              <Plus size={16} />
              {saving
                ? "Enregistrement..."
                : editingLocation
                  ? "Enregistrer"
                  : "Ajouter l'emplacement"}
            </button>

            {editingLocation && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-[#e9ebf5] px-5 py-2.5 text-sm font-medium text-[#343b60] hover:bg-[#f3f4fb]"
              >
                Annuler
              </button>
            )}
          </div>
        </form>
      </RoleGate>

      {pageError && (
        <p
          role="alert"
          className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          {pageError}
        </p>
      )}

      {/* Liste */}
      {isLoading ? (
        <div
          className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm"
          role="status"
          aria-label="Chargement des emplacements"
        >
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-[#f8f8fd]">
                <tr className="border-b border-[#e9ebf5] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
                  <th className="px-6 py-4">ID</th>
                  <th className="px-6 py-4">Code</th>
                  <th className="px-6 py-4">Nom</th>
                  <th className="px-6 py-4">Description</th>
                  {showActions ? (
                    <th className="px-6 py-4 text-right">Actions</th>
                  ) : null}
                </tr>
              </thead>

              <tbody>
                {Array.from({ length: 5 }, (_, row) => (
                  <tr key={row} className="border-b border-[#f0f1f8] last:border-0">
                    {Array.from({ length: showActions ? 5 : 4 }, (_, column) => (
                      <td key={column} className="px-6 py-4">
                        <div className="h-4 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <span className="sr-only">Chargement des emplacements...</span>
        </div>
      ) : isError ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
          Impossible de charger les emplacements. Vérifiez la connexion au
          backend et votre authentification.
        </div>
      ) : locations.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#d9dcef] bg-white p-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#f0efff] text-[#6d5ef0]">
            <MapPin size={22} />
          </div>
          <h2 className="text-base font-semibold text-[#0f1535]">
            Aucun emplacement
          </h2>
          <p className="mt-2 text-sm text-[#6b7194]">
            Cet entrepôt ne possède pas encore d&apos;emplacement enregistré.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[#e9ebf5] bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-[#e9ebf5] px-6 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0f1535]">
                Emplacements de stockage
              </h2>
              <p className="mt-1 text-xs text-[#9298b4]">
                {locations.length} emplacement(s)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead className="bg-[#f8f8fd]">
                <tr className="border-b border-[#e9ebf5] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
                  <th className="px-6 py-4">ID</th>
                  <th className="px-6 py-4">Code</th>
                  <th className="px-6 py-4">Nom</th>
                  <th className="px-6 py-4">Description</th>
                  {showActions ? (
                    <th className="px-6 py-4 text-right">Actions</th>
                  ) : null}
                </tr>
              </thead>

              <tbody>
                {paginatedLocations.map((location) => (
                  <tr
                    key={location.id}
                    className="border-b border-[#f0f1f8] last:border-0 hover:bg-[#fafaff]"
                  >
                    <td className="px-6 py-4 text-sm text-[#9298b4]">
                      #{location.id}
                    </td>

                    <td className="px-6 py-4">
                      <span className="inline-flex rounded-md bg-[#f0efff] px-2.5 py-1 font-mono text-xs font-semibold text-[#6d5ef0]">
                        {location.code}
                      </span>
                    </td>

                    <td className="px-6 py-4 text-sm font-semibold text-[#0f1535]">
                      {location.name}
                    </td>

                    <td className="px-6 py-4 text-sm text-[#6b7194]">
                      {location.description || (
                        <span className="text-[#9298b4]">
                          Aucune description
                        </span>
                      )}
                    </td>

                    {showActions ? (
                      <td className="px-6 py-4">
                        <div className="flex justify-end gap-2">
                          <RoleGate allowedRoles={["ADMIN", "STOCK_MANAGER"]}>
                            <button
                              type="button"
                              onClick={() => openEdit(location)}
                              title="Modifier"
                              aria-label={`Modifier l'emplacement ${location.code}`}
                              className="rounded-lg p-2 text-[#6d5ef0] transition hover:bg-[#f0efff]"
                            >
                              <Pencil size={17} aria-hidden="true" />
                            </button>
                          </RoleGate>

                          <RoleGate allowedRoles={["ADMIN"]}>
                            <button
                              type="button"
                              disabled={deletingId === location.id}
                              onClick={() => handleDelete(location)}
                              title="Supprimer"
                              aria-label={`Supprimer l'emplacement ${location.code}`}
                              className="rounded-lg p-2 text-red-500 transition hover:bg-red-50 disabled:opacity-40"
                            >
                              <Trash2 size={17} aria-hidden="true" />
                            </button>
                          </RoleGate>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Pagination
        page={currentPage}
        totalPages={totalPages}
        totalItems={locations.length}
        itemLabel="emplacement(s)"
        onPageChange={setPage}
      />
    </div>
  );
}

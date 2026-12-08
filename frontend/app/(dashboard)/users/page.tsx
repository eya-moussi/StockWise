"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Users,
  ShieldAlert,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  X,
  KeyRound,
} from "lucide-react";

import { getUserId } from "@/lib/auth";
import Pagination from "@/components/Pagination";
import {
  usersService,
  User,
  ROLE_OPTIONS,
  CreateUserDto,
} from "@/services/users";

const PAGE_SIZE = 10;

const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/;
const PERSON_NAME_PATTERN = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?: [A-Za-zÀ-ÖØ-öø-ÿ]+)*$/;
const ERP_EMAIL_PATTERN = /^[A-Za-z0-9._%+-]+@erp\.local$/;

function roleLabel(roleId: number) {
  return ROLE_OPTIONS.find((role) => role.id === roleId)?.label ?? "—";
}

export default function UsersPage() {
  const queryClient = useQueryClient();

  const [pageError, setPageError] = useState("");

  // État du formulaire (création ou modification).
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleId, setRoleId] = useState<number>(3);
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [page, setPage] = useState(1);

  const { data: users = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["users"],
    queryFn: usersService.getAll,
  });

  const totalPages = Math.max(1, Math.ceil(users.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const paginatedUsers = users.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  function openCreateForm() {
    setEditingUser(null);
    setFullName("");
    setEmail("");
    setPassword("");
    setRoleId(3);
    setFormError("");
    setIsFormOpen(true);
  }

  function openEditForm(user: User) {
    setEditingUser(user);
    setFullName(user.fullName);
    setEmail(user.email);
    setPassword("");
    setRoleId(user.roleId);
    setFormError("");
    setIsFormOpen(true);
  }

  function closeForm() {
    if (saving) {
      return;
    }
    setIsFormOpen(false);
    setEditingUser(null);
    setFormError("");
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const trimmedName = fullName.trim();
    const trimmedEmail = email.trim();

    if (!trimmedName) {
      setFormError("Veuillez saisir le nom complet.");
      return;
    }
    if (!trimmedEmail) {
      setFormError("Veuillez saisir l'email.");
      return;
    }
    if (!PERSON_NAME_PATTERN.test(trimmedName)) {
      setFormError(
        "Le nom ne doit contenir que des lettres et des espaces (pas de chiffres ni de symboles)."
      );
      return;
    }
    if (!ERP_EMAIL_PATTERN.test(trimmedEmail)) {
      setFormError("L'email doit se terminer par @erp.local.");
      return;
    }

    const requiresPassword = !editingUser;
    if (requiresPassword && !password) {
      setFormError("Veuillez saisir un mot de passe.");
      return;
    }
    if (password && (password.length < 8 || !PASSWORD_PATTERN.test(password))) {
      setFormError(
        "Le mot de passe doit contenir au moins 8 caractères, une majuscule, une minuscule et un chiffre."
      );
      return;
    }

    try {
      setSaving(true);
      setFormError("");
      setPageError("");

      if (editingUser) {
        await usersService.update(editingUser.id, {
          fullName: trimmedName,
          email: trimmedEmail,
          roleId,
          password: password || undefined,
        });
      } else {
        const payload: CreateUserDto = {
          fullName: trimmedName,
          email: trimmedEmail,
          password,
          roleId,
        };
        await usersService.create(payload);
      }

      await queryClient.invalidateQueries({ queryKey: ["users"] });
      setIsFormOpen(false);
      setEditingUser(null);
    } catch (error) {
      console.error("Erreur enregistrement utilisateur :", error);
      setFormError(
        "Impossible d'enregistrer l'utilisateur. Vérifiez les données (email déjà utilisé ?) et vos droits."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(user: User) {
    setPageError("");

    if (user.id === getUserId()) {
      setPageError("Vous ne pouvez pas supprimer votre propre compte.");
      return;
    }

    if (
      !window.confirm(
        `Supprimer définitivement le compte de ${user.fullName} (${user.email}) ?`
      )
    ) {
      return;
    }

    try {
      setDeletingId(user.id);
      await usersService.remove(user.id);
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    } catch (error) {
      console.error("Erreur suppression utilisateur :", error);
      setPageError(
        "Impossible de supprimer cet utilisateur. Il est peut-être lié à des mouvements ou alertes."
      );
    } finally {
      setDeletingId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20 text-[#6b7194]">
        <Loader2 className="mr-2 animate-spin" size={20} />
        Chargement des utilisateurs...
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        <div className="mb-2 flex items-center gap-2 font-semibold">
          <ShieldAlert size={18} />
          Accès refusé ou erreur de chargement
        </div>
        <p>
          Cette page est réservée aux administrateurs. Vérifiez votre rôle
          et la connexion au serveur.
        </p>
        <button
          type="button"
          onClick={() => void refetch()}
          className="mt-3 rounded-lg border border-red-200 bg-white px-3 py-2 font-medium transition-colors hover:bg-red-100"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const fieldClass =
    "w-full rounded-xl border border-[#e9ebf5] bg-[#fafaff] px-4 py-3 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] transition focus:border-[#6d5ef0]";

  return (
    <div className="mx-auto max-w-7xl">
      {/* En-tête */}
      <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
            <Users size={17} />
            Administration
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
            Utilisateurs
          </h1>

          <p className="mt-2 text-sm text-[#6b7194]">
            Créez, modifiez et supprimez les comptes utilisateurs et leurs rôles.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="inline-flex items-center gap-2 rounded-xl bg-[#6d5ef0] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0]"
        >
          <Plus size={18} />
          Nouvel utilisateur
        </button>
      </div>

      {/* Message d'erreur */}
      {pageError && (
        <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {pageError}
        </div>
      )}

      {/* Tableau des utilisateurs */}
      <section className="rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[#e9ebf5] text-[#6b7194]">
                <th className="pb-3 font-medium">Nom complet</th>
                <th className="pb-3 font-medium">E-mail</th>
                <th className="pb-3 font-medium">Rôle</th>
                <th className="pb-3 font-medium">Inscrit le</th>
                <th className="pb-3 text-right font-medium">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#f2f3f9]">
              {paginatedUsers.map((user: User) => (
                <tr key={user.id} className="hover:bg-[#fafaff]">
                  <td className="py-4 font-medium text-[#0f1535]">
                    {user.fullName}
                  </td>
                  <td className="py-4 text-[#6b7194]">{user.email}</td>
                  <td className="py-4">
                    <span className="inline-flex rounded-full bg-[#eeedfc] px-3 py-1 text-xs font-semibold text-[#6d5ef0]">
                      {roleLabel(user.roleId)}
                    </span>
                  </td>
                  <td className="py-4 text-[#6b7194]">
                    {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                  </td>
                  <td className="py-4">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEditForm(user)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#e9ebf5] px-3 py-2 text-xs font-medium text-[#343b60] transition hover:bg-[#f3f4fb]"
                        aria-label={`Modifier ${user.fullName}`}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        Modifier
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(user)}
                        disabled={deletingId === user.id}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-60"
                        aria-label={`Supprimer ${user.fullName}`}
                      >
                        {deletingId === user.id ? (
                          <Loader2 className="animate-spin" size={14} aria-hidden="true" />
                        ) : (
                          <Trash2 size={14} aria-hidden="true" />
                        )}
                        Supprimer
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="py-10 text-center text-sm text-[#9a9db5]"
                  >
                    Aucun utilisateur trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <Pagination
          page={currentPage}
          totalPages={totalPages}
          totalItems={users.length}
          itemLabel="utilisateur(s)"
          onPageChange={setPage}
        />
      </section>

      {/* Formulaire création / modification */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1535]/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#e9ebf5] bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-[#0f1535]">
                  {editingUser ? "Modifier l'utilisateur" : "Nouvel utilisateur"}
                </h2>
                <p className="mt-1 text-sm text-[#6b7194]">
                  {editingUser
                    ? "Mettez à jour les informations du compte."
                    : "Créez un compte et attribuez-lui un rôle."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeForm}
                className="rounded-lg p-1.5 text-[#6b7194] transition hover:bg-[#f3f4fb]"
                aria-label="Fermer"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="fullName"
                  className="mb-1.5 block text-sm font-medium text-[#343b60]"
                >
                  Nom complet *
                </label>
                <input
                  id="fullName"
                  type="text"
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  placeholder="Ex. Sarah Ben Salem"
                  maxLength={100}
                  required
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-sm font-medium text-[#343b60]"
                >
                  Email *
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="prenom.nom@erp.local"
                  required
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-sm font-medium text-[#343b60]"
                >
                  Mot de passe {editingUser ? "(laisser vide pour conserver)" : "*"}
                </label>
                <div className="relative">
                  <KeyRound
                    size={16}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#9298b4]"
                  />
                  <input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder="Au moins 8 caractères, 1 maj., 1 min., 1 chiffre"
                    required={!editingUser}
                    className={`${fieldClass} pl-9`}
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="roleId"
                  className="mb-1.5 block text-sm font-medium text-[#343b60]"
                >
                  Rôle *
                </label>
                <select
                  id="roleId"
                  value={roleId}
                  onChange={(event) => setRoleId(Number(event.target.value))}
                  className={fieldClass}
                >
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role.id} value={role.id}>
                      {role.label}
                    </option>
                  ))}
                </select>
              </div>

              {formError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                  {formError}
                </div>
              )}

              <div className="flex flex-wrap gap-3 border-t border-[#e9ebf5] pt-5">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#6d5ef0] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? "Enregistrement..."
                    : editingUser
                      ? "Enregistrer"
                      : "Créer l'utilisateur"}
                </button>

                <button
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                  className="rounded-xl border border-[#e9ebf5] px-5 py-3 text-sm font-medium text-[#343b60] transition hover:bg-[#f3f4fb] disabled:opacity-50"
                >
                  Annuler
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users, ShieldAlert, Loader2 } from "lucide-react";

import { usersService, User, ROLE_OPTIONS } from "@/services/users";

export default function UsersPage() {
  const queryClient = useQueryClient();

  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [pageError, setPageError] = useState("");

  // Chargement de la liste des utilisateurs via TanStack Query.
  // La clé ["users"] permet d'invalider le cache après une modification.
  const { data: users = [], isLoading, isError } = useQuery({
    queryKey: ["users"],
    queryFn: usersService.getAll,
  });

  // Change le rôle d'un utilisateur. Seul ADMIN peut appeler ce endpoint.
  async function handleRoleChange(userId: number, newRoleId: number) {
    setUpdatingId(userId);
    setPageError("");

    try {
      await usersService.updateRole(userId, { roleId: newRoleId });
      // On recharge la liste pour refléter le changement.
      await queryClient.invalidateQueries({ queryKey: ["users"] });
    } catch (error) {
      console.error("Erreur changement de rôle :", error);
      setPageError(
        "Impossible de modifier le rôle. Vérifiez que vous êtes connecté en tant qu'ADMIN."
      );
    } finally {
      setUpdatingId(null);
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
      <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
        <div className="mb-2 flex items-center gap-2 font-semibold">
          <ShieldAlert size={18} />
          Accès refusé ou erreur de chargement
        </div>
        <p>
          Cette page est réservée aux administrateurs. Vérifiez votre rôle
          et la connexion au serveur.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl">
      {/* En-tête */}
      <div className="mb-8">
        <div className="mb-2 flex items-center gap-2 text-sm text-[#6b7194]">
          <Users size={17} />
          Administration
        </div>

        <h1 className="text-3xl font-bold tracking-tight text-[#0f1535]">
          Utilisateurs
        </h1>

        <p className="mt-2 text-sm text-[#6b7194]">
          Gérez les comptes utilisateurs et leurs rôles. Seul un administrateur
          peut modifier un rôle.
        </p>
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
                <th className="pb-3 font-medium">Email</th>
                <th className="pb-3 font-medium">Rôle</th>
                <th className="pb-3 font-medium">Inscrit le</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-[#f2f3f9]">
              {users.map((user: User) => (
                <tr key={user.id} className="hover:bg-[#fafaff]">
                  <td className="py-4 font-medium text-[#0f1535]">
                    {user.fullName}
                  </td>
                  <td className="py-4 text-[#6b7194]">{user.email}</td>
                  <td className="py-4">
                    <div className="flex items-center gap-2">
                      <select
                        value={user.roleId}
                        disabled={updatingId === user.id}
                        onChange={(e) =>
                          handleRoleChange(user.id, Number(e.target.value))
                        }
                        className="rounded-lg border border-[#e9ebf5] bg-white px-3 py-2 text-sm text-[#0f1535] outline-none focus:border-[#6d5ef0] disabled:opacity-60"
                        aria-label={`Changer le rôle de ${user.fullName}`}
                      >
                        {ROLE_OPTIONS.map((role) => (
                          <option key={role.id} value={role.id}>
                            {role.label}
                          </option>
                        ))}
                      </select>

                      {updatingId === user.id && (
                        <Loader2 className="animate-spin text-[#6d5ef0]" size={16} />
                      )}
                    </div>
                  </td>
                  <td className="py-4 text-[#6b7194]">
                    {new Date(user.createdAt).toLocaleDateString("fr-FR")}
                  </td>
                </tr>
              ))}

              {users.length === 0 && (
                <tr>
                  <td
                    colSpan={4}
                    className="py-10 text-center text-sm text-[#9a9db5]"
                  >
                    Aucun utilisateur trouvé.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

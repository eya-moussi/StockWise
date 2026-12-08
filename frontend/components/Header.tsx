
"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Bell, UserRound, LogOut, Menu } from "lucide-react";
import {
  getUserRoleSnapshot,
  getServerUserRoleSnapshot,
  subscribeToAuthChanges,
  logout,
  UserRole,
} from "@/lib/auth";
import { alertsService } from "@/services/alerts";

const roleLabels: Record<UserRole, string> = {
  ADMIN: "Administrateur",
  STOCK_MANAGER: "Gestionnaire de stock",
  VIEWER: "Consultation seule",
};

export default function Header({
  onMenuClick,
  menuOpen,
  menuButtonRef,
}: {
  onMenuClick: () => void;
  menuOpen: boolean;
  menuButtonRef: React.RefObject<HTMLButtonElement | null>;
}) {
  const router = useRouter();

  const role = useSyncExternalStore(
    subscribeToAuthChanges,
    getUserRoleSnapshot,
    getServerUserRoleSnapshot
  );

  const canViewAlerts = role === "ADMIN" || role === "STOCK_MANAGER";

  const { data: toVerifyAlerts = [] } = useQuery({
    queryKey: ["alerts", "to-verify-count"],
    queryFn: () => alertsService.getAll({ status: "TO_VERIFY" }),
    enabled: canViewAlerts,
    refetchInterval: 30000,
  });
  const toVerifyCount = toVerifyAlerts.length;

  const handleLogout = () => {
    logout();
    router.replace("/login");
  };

  return (
    <header className="flex min-h-20 items-center border-b border-[#e9ebf5] bg-white px-4 py-4 lg:px-8">

      <button
        ref={menuButtonRef}
        type="button"
        onClick={onMenuClick}
        aria-label="Ouvrir le menu"
        aria-expanded={menuOpen}
        aria-controls="app-sidebar"
        className="rounded-xl p-2 text-text-secondary hover:bg-background lg:hidden"
      >
        <Menu size={22} aria-hidden="true" />
      </button>

      {/* Actions utilisateur */}
      <div className="ml-auto flex items-center gap-5">

        {/* Notifications */}
        {canViewAlerts ? (
          <button
            type="button"
            aria-label={
              toVerifyCount > 0
                ? `${toVerifyCount} alerte(s) à vérifier`
                : "Notifications"
            }
            title={
              toVerifyCount > 0
                ? `${toVerifyCount} alerte(s) à vérifier`
                : "Aucune alerte à vérifier"
            }
            onClick={() => router.push("/alerts")}
            className="relative rounded-xl p-2 text-[#6b7194] transition-colors hover:bg-[#f3f4fb] hover:text-[#6d5ef0]"
          >
            <Bell size={21} aria-hidden="true" />
            {toVerifyCount > 0 ? (
              <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-5 text-white">
                {toVerifyCount > 99 ? "99+" : toVerifyCount}
              </span>
            ) : null}
          </button>
        ) : null}

        {/* Profil et déconnexion */}
        <div className="flex items-center gap-3">

          {/* Profil */}
          <div className="flex items-center gap-3 rounded-xl px-2 py-1.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#eeedfc] text-[#6d5ef0]">
              <UserRound size={21} />
            </div>

            <div className="hidden text-left sm:block">
              <p className="text-sm font-semibold text-[#0f1535]">
                {role ? roleLabels[role] : "Utilisateur"}
              </p>
            </div>
          </div>

          {/* Logout */}
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-2 rounded-xl border border-[#e9ebf5] px-3 py-2 text-sm font-medium text-[#6b7194] transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-600"
          >
            <LogOut size={17} aria-hidden="true" />
            <span className="hidden sm:inline">Se déconnecter</span>
          </button>

        </div>
      </div>
    </header>
  );
}

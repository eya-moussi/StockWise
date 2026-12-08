"use client";

import { useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Bell, LogOut, Menu } from "lucide-react";
import { getUserRoleSnapshot, getServerUserRoleSnapshot, subscribeToAuthChanges, logout, UserRole } from "@/lib/auth";
import { alertsService } from "@/services/alerts";

const roleLabels: Record<UserRole, string> = { ADMIN: "Administrateur", STOCK_MANAGER: "Gestionnaire de stock", VIEWER: "Consultation seule" };

export default function Header({ onMenuClick, menuOpen, menuButtonRef }: { onMenuClick: () => void; menuOpen: boolean; menuButtonRef: React.RefObject<HTMLButtonElement | null>; }) {
  const router = useRouter();
  const role = useSyncExternalStore(subscribeToAuthChanges, getUserRoleSnapshot, getServerUserRoleSnapshot);
  const canViewAlerts = role === "ADMIN" || role === "STOCK_MANAGER";
  const { data: toVerifyAlerts = [] } = useQuery({
    queryKey: ["alerts", "to-verify-count"],
    queryFn: () => alertsService.getAll({ status: "TO_VERIFY" }),
    enabled: canViewAlerts,
    refetchInterval: 30000,
  });
  const toVerifyCount = toVerifyAlerts.length;
  const handleLogout = () => { logout(); router.replace("/login"); };

  return (
    <header className="flex min-h-16 items-center border-b border-[#e6e8eb] bg-white px-4 py-3 lg:px-8">
      <button ref={menuButtonRef} type="button" onClick={onMenuClick} aria-label="Ouvrir le menu" aria-expanded={menuOpen} aria-controls="app-sidebar" className="rounded-md p-2 text-text-secondary hover:bg-background lg:hidden">
        <Menu size={20} aria-hidden="true" />
      </button>

      <div className="ml-auto flex items-center gap-4">
        {canViewAlerts ? (
          <button type="button" aria-label={toVerifyCount > 0 ? `${toVerifyCount} alerte(s) à vérifier` : "Notifications"} title={toVerifyCount > 0 ? `${toVerifyCount} alerte(s) à vérifier` : "Aucune alerte à vérifier"} onClick={() => router.push("/alerts")} className="relative rounded-md p-2 text-[#5f6b76] transition-colors hover:bg-[#f6f7f8] hover:text-[#17212b]">
            <Bell size={20} aria-hidden="true" />
            {toVerifyCount > 0 ? <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-semibold leading-5 text-white">{toVerifyCount > 99 ? "99+" : toVerifyCount}</span> : null}
          </button>
        ) : null}

        <div className="flex items-center gap-3 border-l border-[#e6e8eb] pl-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#edf5f4] text-[12px] font-semibold text-[#1f5f5b]">
            {(role ? roleLabels[role] : "U").slice(0, 1)}
          </div>
          <div className="hidden text-left sm:block">
            <p className="text-[13px] font-medium text-[#17212b]">{role ? roleLabels[role] : "Utilisateur"}</p>
            <p className="text-[11px] text-[#7b8792]">Session active</p>
          </div>
          <button type="button" onClick={handleLogout} className="ml-2 inline-flex items-center gap-2 rounded-md border border-[#d9dee3] px-3 py-2 text-[13px] font-medium text-[#52606d] transition-colors hover:border-[#c9d2d9] hover:bg-[#f8f9fa] hover:text-[#17212b]">
            <LogOut size={16} aria-hidden="true" />
            <span className="hidden sm:inline">Déconnexion</span>
          </button>
        </div>
      </div>
    </header>
  );
}
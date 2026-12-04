import api from "@/lib/api";

// Rôles disponibles dans l'application (doivent correspondre au backend).
export type RoleName = "ADMIN" | "STOCK_MANAGER" | "VIEWER";

// Identifiants des rôles utilisés pour l'édition (correspondent au seed backend).
export const ROLE_OPTIONS: { id: number; name: RoleName; label: string }[] = [
  { id: 1, name: "ADMIN", label: "Administrateur" },
  { id: 2, name: "STOCK_MANAGER", label: "Gestionnaire de stock" },
  { id: 3, name: "VIEWER", label: "Lecteur" },
];

// Représentation d'un utilisateur renvoyée par l'API.
export interface User {
  id: number;
  fullName: string;
  email: string;
  roleId: number;
  roleName: RoleName;
  createdAt: string;
  updatedAt: string;
}

// DTO pour modifier le rôle d'un utilisateur.
export interface UpdateUserRoleDto {
  roleId: number;
}

// DTO pour créer un utilisateur (ADMIN uniquement).
export interface CreateUserDto {
  fullName: string;
  email: string;
  password: string;
  roleId: number;
}

// DTO pour modifier un utilisateur (ADMIN uniquement).
export interface UpdateUserDto {
  fullName?: string;
  email?: string;
  password?: string;
  roleId?: number;
}

// Service de gestion des utilisateurs côté frontend.
export const usersService = {
  // Récupérer la liste complète des utilisateurs (ADMIN uniquement).
  getAll: async (): Promise<User[]> => {
    const response = await api.get<User[]>("/users");
    return response.data;
  },

  // Récupérer le profil de l'utilisateur connecté.
  getMe: async (): Promise<User> => {
    const response = await api.get<User>("/users/me");
    return response.data;
  },

  // Créer un utilisateur (ADMIN uniquement).
  create: async (data: CreateUserDto): Promise<User> => {
    const response = await api.post<User>("/users", data);
    return response.data;
  },

  // Modifier un utilisateur (ADMIN uniquement).
  update: async (id: number, data: UpdateUserDto): Promise<User> => {
    const response = await api.patch<User>(`/users/${id}`, data);
    return response.data;
  },

  // Changer le rôle d'un utilisateur (ADMIN uniquement).
  updateRole: async (id: number, data: UpdateUserRoleDto): Promise<User> => {
    const response = await api.patch<User>(`/users/${id}/role`, data);
    return response.data;
  },

  // Supprimer un utilisateur (ADMIN uniquement).
  remove: async (id: number): Promise<void> => {
    await api.delete(`/users/${id}`);
  },
};

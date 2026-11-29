# Checklist sécurité et RBAC

Cette liste résume les contrôles mis en place sur le projet.

## Authentification

- [x] Mots de passe hachés avec Argon2.
- [x] Authentification par JWT avec expiration.
- [x] Routes API protégées par `JwtAuthGuard`.

## Autorisation (RBAC)

- [x] Trois rôles définis : `ADMIN`, `STOCK_MANAGER`, `VIEWER`.
- [x] Décorateur `@Roles()` appliqué sur les endpoints sensibles.
- [x] `RolesGuard` vérifie le rôle contenu dans le JWT.
- [x] Gestion des utilisateurs réservée à `ADMIN`.
- [x] Endpoint `/users/me` accessible à tout utilisateur authentifié.

## Validation des entrées

- [x] DTOs validés avec `class-validator`.
- [x] Quantités de mouvement obligatoirement entières et positives (sauf corrections signées).
- [x] Vérification de l'existence du produit, de l'entrepôt et de la localité.

## Stock

- [x] Mise à jour atomique des niveaux de stock via `updateMany` conditionnel.
- [x] Transactions Prisma pour les transferts (débit + crédit + lien).
- [x] Correction avec delta signé enregistré tel quel.

## Tests

- [x] Tests unitaires sur les mouvements de stock.
- [x] Tests unitaires sur la gestion des utilisateurs.
- [x] Tests de vérification RBAC sur le contrôleur utilisateurs.

## Points à surveiller

- [ ] Faire tourner les tests E2E avec une base de données dédiée.
- [ ] Auditer périodiquement les routes publiques (`stock-levels`, etc.).
- [ ] Renforcer la politique de mots de passe côté frontend.

# Guide utilisateur StockWise

Ce guide explique comment utiliser l'application selon votre rôle. StockWise distingue trois rôles : **ADMIN**, **STOCK_MANAGER** et **VIEWER**.

## Connexion

1. Ouvrez la page `/login`.
2. Saisissez votre email et votre mot de passe.
3. Le backend vérifie vos identifiants et vous renvoie un token JWT.
4. Ce token est stocké dans le navigateur et envoyé automatiquement à chaque requête.

## Rôles et permissions

| Page / Action | ADMIN | STOCK_MANAGER | VIEWER |
|---------------|-------|---------------|--------|
| Dashboard | ✅ | ✅ | ✅ |
| Produits (CRUD) | ✅ | ✅ | ✅ |
| Catégories | ✅ | ✅ | ✅ |
| Entrepôts | ✅ | ✅ | ✅ |
| Mouvements de stock | ✅ | ✅ | ✅ |
| Inventaires | ✅ | ✅ | ✅ |
| Alertes | ✅ | ✅ | ✅ |
| Utilisateurs / rôles | ✅ | ❌ | ❌ |
| Journaux d'audit | ✅ | ✅ | ✅ |

## Parcours par rôle

### ADMIN

- Accédez à **Utilisateurs** pour consulter la liste des comptes.
- Changez le rôle d'un utilisateur via le menu déroulant dans le tableau.
- Le changement est immédiatement appliqué côté backend.

### STOCK_MANAGER

- Gérez les entrées, sorties et transferts de stock.
- Créez des inventaires et validez-les pour générer des corrections.
- Consultez les alertes de stock bas pour anticiper les ruptures.

### VIEWER

- Consultez le dashboard, les produits, les mouvements et les alertes.
- Toute tentative de modification sera bloquée par l'API (erreur 403).

## Astuces

- Le dashboard affiche des chiffres réels et les dernières alertes.
- La page **Alertes** regroupe les produits sous le seuil minimum et les 10 derniers mouvements.

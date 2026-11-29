# StockWise

Plateforme web de gestion de stock avec réapprovisionnement prédictif.

## Tech Stack

- **Backend** : NestJS, Prisma, PostgreSQL, JWT/Passport, Argon2, Swagger, Jest.
- **Frontend** : Next.js (App Router), React, TypeScript, Tailwind CSS, TanStack Query, Axios.
- **Déploiement** : Vercel (frontend), Render (backend), Neon (PostgreSQL).

## Fonctionnalités

- Authentification JWT avec hachage Argon2.
- Contrôle d'accès par rôles (ADMIN, STOCK_MANAGER, VIEWER).
- Gestion des produits, catégories, entrepôts et localités.
- Mouvements de stock (IN, OUT, TRANSFER, retours, corrections).
- Inventaires avec calcul des écarts et validation.
- Alertes de stock bas et tableau de bord connecté aux données.
- Gestion des utilisateurs réservée à ADMIN.
- Journaux d'audit.

## Démarrage local

### Backend

```bash
cd backend
npm install
cp .env.example .env   # renseigner DATABASE_URL et JWT_SECRET
npx prisma generate
npx prisma migrate dev
npx prisma db seed
npm run start:dev
```

API : http://localhost:3001  
Swagger : http://localhost:3001/api/docs

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Frontend : http://localhost:3000

## Tests

```bash
# Backend
cd backend
npm run test

# Frontend
cd frontend
npm run build
```

## Documentation

- `docs/guide-utilisateur.md` : guide par rôle.
- `docs/checklist-securite.md` : contrôles sécurité/RBAC mis en place.
- `scripts/demo-rbac.sh` : démonstration du contrôle d'accès par rôle.
- `ai-service/` : service Python de détection d'anomalies (Isolation Forest).

## Version

v1.0.0

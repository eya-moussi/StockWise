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

## Lancement local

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

## Lancement dans GitHub Codespaces

```bash
bash scripts/codespace-dev.sh
```

Le script démarre PostgreSQL et le service d'IA avec Docker Compose, prépare `backend/.env`, applique les migrations, lance l'API en arrière-plan puis le frontend. Ouvrez ensuite le port **3000** dans l'onglet **Ports** de Codespaces.

Next relaie les appels `/api/v1` vers l'API grâce à `API_PROXY_TARGET` : le port 3001 peut rester privé.

Comptes de démonstration :

- `admin@erp.local` ;
- `stock.manager@erp.local` ;
- `viewer@erp.local`.

Les mots de passe sont ceux définis par les variables `SEED_ADMIN_PASSWORD`, `SEED_STOCK_MANAGER_PASSWORD` et `SEED_VIEWER_PASSWORD` dans `backend/.env`.

## Déploiement

Les offres gratuites suffisent pour une démonstration, mais leurs limites sont à vérifier sur chaque site.

### Base de données (Neon)

Créer une base PostgreSQL sur Neon et récupérer son URL de connexion pour la variable `DATABASE_URL`.

Créer ensuite les tables et les comptes depuis un poste :

```bash
cd backend
npm install
DATABASE_URL="<url neon>" npx prisma migrate deploy
DATABASE_URL="<url neon>" SEED_ADMIN_PASSWORD="…" SEED_STOCK_MANAGER_PASSWORD="…" SEED_VIEWER_PASSWORD="…" npx prisma db seed
```

### Service d'IA (optionnel, Render)

Déployer `ai-service/` sur Render en **Web Service Docker**, avec `ai-service` comme Root Directory et la variable `PORT=8000`.

Sans ce service, le backend applique la règle de secours.

### Backend (Render)

Déployer le backend sur Render en **Web Service Docker**, avec `backend` comme Root Directory et les variables suivantes :

- `DATABASE_URL` : l'URL Neon ;
- `JWT_SECRET` : un secret long et aléatoire ;
- `CORS_ORIGINS` : l'URL Vercel, sans `/` final ;
- `AI_SERVICE_URL` : l'URL du service d'IA, si déployé.

### Frontend (Vercel)

Déployer le frontend sur Vercel avec `frontend` comme Root Directory et la variable `NEXT_PUBLIC_API_BASE_URL=https://<api>.onrender.com/api/v1`.

Une variable `NEXT_PUBLIC_…` modifiée demande un redéploiement.

### Finalisation

Mettre l'URL Vercel exacte dans `CORS_ORIGINS` sur Render, puis redéployer le backend.

L'offre gratuite de Render met les services en veille : ouvrir `https://<api>.onrender.com/api/docs` deux minutes avant une démonstration.

Ne jamais committer de `.env` ni de secret.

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

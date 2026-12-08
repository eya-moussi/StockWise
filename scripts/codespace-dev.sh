#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

docker compose up -d --wait postgres ai

if [ ! -f backend/.env ]; then
  cat > backend/.env <<EOF
DATABASE_URL="postgresql://postgres:postgres@localhost:5436/mip_erp?schema=public"
AI_SERVICE_URL="http://localhost:8011"
CORS_ORIGINS="http://localhost:3000"
JWT_SECRET="$(openssl rand -hex 32)"
SEED_ADMIN_PASSWORD="StockWise-Admin-Dev!"
SEED_STOCK_MANAGER_PASSWORD="StockWise-Manager-Dev!"
SEED_VIEWER_PASSWORD="StockWise-Viewer-Dev!"
EOF
fi

cd backend
npm install
npx prisma generate
npx prisma migrate deploy

USER_COUNT="$(node -e 'const { PrismaClient } = require("@prisma/client"); const prisma = new PrismaClient(); prisma.user.count().then((count) => console.log(count)).finally(() => prisma.$disconnect());')"
if [ "$USER_COUNT" = "0" ]; then
  npx prisma db seed
fi

mkdir -p "$ROOT_DIR/logs"
npm run start:dev > "$ROOT_DIR/logs/codespace-api.log" 2>&1 &
API_PID=$!
trap 'kill "$API_PID" 2>/dev/null || true' EXIT

cd "$ROOT_DIR/frontend"
npm install
API_PROXY_TARGET="http://localhost:3001" NEXT_PUBLIC_API_BASE_URL="/api/v1" npm run dev

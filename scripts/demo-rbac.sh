#!/usr/bin/env bash
# Script de démonstration du contrôle d'accès basé sur les rôles (RBAC).
# Usage : bash scripts/demo-rbac.sh
# Nécessite : curl, jq (optionnel mais recommandé)

set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:3001/api/v1}"
ADMIN_EMAIL="${ADMIN_EMAIL:-ad@test.com}"
ADMIN_PASSWORD="${ADMIN_PASSWORD:-Admin123}"

VIEWER_EMAIL="viewer-demo-$(date +%s)@test.com"
VIEWER_PASSWORD="Viewer123!"

# Couleurs pour la lisibilité
GREEN='\033[0;32m'
RED='\033[0;31m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

function log() {
  echo -e "${YELLOW}[DEMO]${NC} $1"
}

function check_status() {
  local status=$1
  local expected=$2
  local label=$3

  if [ "$status" -eq "$expected" ]; then
    echo -e "${GREEN}✓${NC} $label (HTTP $status)"
  else
    echo -e "${RED}✗${NC} $label (HTTP $status, attendu $expected)"
    exit 1
  fi
}

log "=== Démonstration RBAC sur $BASE_URL ==="
echo

# 1. Connexion ADMIN
log "1. Connexion en tant qu'ADMIN ($ADMIN_EMAIL)"
ADMIN_TOKEN=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$ADMIN_EMAIL\",\"password\":\"$ADMIN_PASSWORD\"}" | jq -r '.access_token')

if [ "$ADMIN_TOKEN" = "null" ] || [ -z "$ADMIN_TOKEN" ]; then
  echo -e "${RED}✗${NC} Échec de la connexion ADMIN"
  exit 1
fi
log "   Token ADMIN récupéré."
echo

# 2. ADMIN accède à la liste des utilisateurs
log "2. ADMIN tente d'accéder à /users"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$BASE_URL/users" \
  -H "Authorization: Bearer $ADMIN_TOKEN")
check_status "$STATUS" 200 "ADMIN peut lister les utilisateurs"
echo

# 3. Inscription d'un VIEWER
log "3. Inscription d'un nouveau VIEWER ($VIEWER_EMAIL)"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$BASE_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"Démo Viewer\",\"email\":\"$VIEWER_EMAIL\",\"password\":\"$VIEWER_PASSWORD\"}")
check_status "$STATUS" 201 "Inscription du VIEWER"
echo

# 4. Connexion VIEWER
log "4. Connexion en tant que VIEWER"
VIEWER_TOKEN=$(curl -s -X POST "$BASE_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"$VIEWER_EMAIL\",\"password\":\"$VIEWER_PASSWORD\"}" | jq -r '.access_token')

if [ "$VIEWER_TOKEN" = "null" ] || [ -z "$VIEWER_TOKEN" ]; then
  echo -e "${RED}✗${NC} Échec de la connexion VIEWER"
  exit 1
fi
log "   Token VIEWER récupéré."
echo

# 5. VIEWER tente d'accéder à /users
log "5. VIEWER tente d'accéder à /users"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$BASE_URL/users" \
  -H "Authorization: Bearer $VIEWER_TOKEN")
check_status "$STATUS" 403 "VIEWER est refusé sur la gestion des utilisateurs"
echo

# 6. Requête non authentifiée
log "6. Requête non authentifiée vers /users"
STATUS=$(curl -s -o /dev/null -w "%{http_code}" -X GET "$BASE_URL/users")
check_status "$STATUS" 401 "Requête anonyme rejetée"
echo

log "=== Démonstration terminée avec succès ==="

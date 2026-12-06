-- Phase 0 : direction explicite + numéro de mouvement auto/unique + référence externe.

-- CreateEnum
CREATE TYPE "MovementDirection" AS ENUM ('IN', 'OUT');

-- AlterTable (colonnes ajoutées d'abord en nullable pour permettre la reprise de données)
ALTER TABLE "StockMovement"
ADD COLUMN "direction" "MovementDirection",
ADD COLUMN "externalReference" TEXT;

-- Backfill direction d'après le type et, pour les corrections/transferts, d'après la sémantique existante.
UPDATE "StockMovement"
SET "direction" = CASE
  WHEN "type" IN ('IN', 'RETURN_CLIENT') THEN 'IN'::"MovementDirection"
  WHEN "type" IN ('OUT', 'RETURN_SUPPLIER') THEN 'OUT'::"MovementDirection"
  WHEN "type" = 'CORRECTION' THEN
    CASE WHEN "quantity" < 0 THEN 'OUT'::"MovementDirection" ELSE 'IN'::"MovementDirection" END
  WHEN "type" = 'TRANSFER' THEN
    CASE
      WHEN "relatedMovementId" IS NOT NULL AND "id" < "relatedMovementId"
        THEN 'OUT'::"MovementDirection"
      ELSE 'IN'::"MovementDirection"
    END
  ELSE 'IN'::"MovementDirection"
END
WHERE "direction" IS NULL;

-- Les quantités deviennent des magnitudes positives (l'ancien signe des corrections est porté par "direction").
UPDATE "StockMovement"
SET "quantity" = ABS("quantity")
WHERE "quantity" < 0;

-- Rendre la direction obligatoire.
ALTER TABLE "StockMovement" ALTER COLUMN "direction" SET NOT NULL;

-- Backfill des numéros internes manquants (anciennes données externes facultatives).
UPDATE "StockMovement"
SET "reference" = 'LEGACY-' || "id"
WHERE "reference" IS NULL OR "reference" = '';

-- Disambiguë les éventuelles références dupliquées avant la contrainte d'unicité.
UPDATE "StockMovement" sm
SET "reference" = sm."reference" || '-DUP-' || sm."id"
FROM (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "reference" ORDER BY "id") AS rn
  FROM "StockMovement"
) d
WHERE sm."id" = d."id" AND d.rn > 1;

-- Rendre le numéro interne obligatoire et unique.
ALTER TABLE "StockMovement" ALTER COLUMN "reference" SET NOT NULL;
CREATE UNIQUE INDEX "StockMovement_reference_key" ON "StockMovement"("reference");

-- CreateTable
CREATE TABLE "DocumentSequence" (
    "id" SERIAL NOT NULL,
    "docType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "lastValue" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "DocumentSequence_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DocumentSequence_docType_year_key" ON "DocumentSequence"("docType", "year");

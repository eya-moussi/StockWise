import { Prisma } from '@prisma/client';

/**
 * Prefixes used to build human-readable, unique movement references.
 * The counter itself is stored in the `DocumentSequence` table and is atomic
 * (single INSERT ... ON CONFLICT ... DO UPDATE), so concurrent movements never
 * collide.
 */
export const MOVEMENT_REFERENCE_PREFIX = {
  IN: 'ENT',
  OUT: 'SOR',
  TRANSFER: 'TRF',
  RETURN_CLIENT: 'RCL',
  RETURN_SUPPLIER: 'RFS',
  CORRECTION: 'COR',
} as const;

export type MovementReferenceType = keyof typeof MOVEMENT_REFERENCE_PREFIX;

export async function nextMovementReference(
  tx: Prisma.TransactionClient,
  type: MovementReferenceType,
  year: number = new Date().getFullYear(),
): Promise<string> {
  const prefix = MOVEMENT_REFERENCE_PREFIX[type];

  const rows = await tx.$queryRaw<Array<{ lastValue: number }>>`
    INSERT INTO "DocumentSequence" ("docType", "year", "lastValue")
    VALUES (${prefix}, ${year}, 1)
    ON CONFLICT ("docType", "year")
    DO UPDATE SET "lastValue" = "DocumentSequence"."lastValue" + 1
    RETURNING "lastValue"
  `;

  const value = rows[0]?.lastValue ?? 1;

  return `${prefix}-${year}-${String(value).padStart(6, '0')}`;
}

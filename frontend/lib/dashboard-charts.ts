export interface DailyMovementCount {
  day: string;
  entrees: number;
  sorties: number;
}

// 14 jours, du plus ancien au plus récent, jours vides inclus.
export function groupMovementsByDay(
  movements: { type: string; quantity: number; createdAt: string }[],
  days = 14,
): DailyMovementCount[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const buckets = new Map<string, DailyMovementCount>();
  const ordered: DailyMovementCount[] = [];

  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - offset);

    const bucket: DailyMovementCount = {
      day: date.toLocaleDateString("fr-FR", {
        day: "2-digit",
        month: "2-digit",
      }),
      entrees: 0,
      sorties: 0,
    };

    ordered.push(bucket);
    buckets.set(date.toDateString(), bucket);
  }

  for (const movement of movements) {
    const date = new Date(movement.createdAt);

    if (Number.isNaN(date.getTime())) {
      continue;
    }

    const bucket = buckets.get(date.toDateString());

    if (!bucket) {
      continue;
    }

    const quantity = Number(movement.quantity) || 0;

    if (movement.type === "IN" || movement.type === "RETURN_CLIENT") {
      bucket.entrees += quantity;
    } else if (movement.type === "OUT") {
      bucket.sorties += quantity;
    }
  }

  return ordered;
}

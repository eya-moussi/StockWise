"use client";

import type { InventoryCountLine } from "./InventoryCountLines";

interface DiscrepancyReportProps {
  lines: InventoryCountLine[];
}

function differenceClass(difference: number): string {
  if (difference > 0) {
    return "text-amber-600";
  }

  if (difference < 0) {
    return "text-red-600";
  }

  return "text-emerald-600";
}

function differenceLabel(difference: number): string {
  if (difference > 0) {
    return `+${difference}`;
  }

  return String(difference);
}

function differenceDescription(difference: number): string {
  if (difference > 0) {
    return "Surplus";
  }

  if (difference < 0) {
    return "Shortage";
  }

  return "Match";
}

function productLabel(line: InventoryCountLine): string {
  return line.product?.name ?? "Unknown product";
}

export default function DiscrepancyReport({ lines }: DiscrepancyReportProps) {
  if (lines.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#d9dcef] bg-[#fafaff] p-8 text-center">
        <p className="text-sm text-[#6b7194]">
          No discrepancy data is available for this inventory count.
        </p>
      </div>
    );
  }

  const discrepancyLines = lines.filter((line) => line.discrepancy !== 0);
  const netDifference = lines.reduce(
    (total, line) => total + line.discrepancy,
    0,
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
            Products counted
          </p>
          <p className="mt-1 text-xl font-bold text-[#0f1535]">
            {lines.length}
          </p>
        </div>

        <div className="rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
            Discrepancies
          </p>
          <p
            className={`mt-1 text-xl font-bold ${
              discrepancyLines.length > 0
                ? "text-amber-600"
                : "text-emerald-600"
            }`}
          >
            {discrepancyLines.length}
          </p>
        </div>

        <div className="rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
            Net difference
          </p>
          <p
            className={`mt-1 text-xl font-bold ${differenceClass(netDifference)}`}
          >
            {differenceLabel(netDifference)}
          </p>
        </div>
      </div>

      {lines.map((line) => (
        <div
          key={line.id}
          className="rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#0f1535]">
                {productLabel(line)}
              </p>
              {line.product?.reference && (
                <p className="mt-0.5 text-xs text-[#9298b4]">
                  {line.product.reference}
                </p>
              )}
            </div>

            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
                line.discrepancy > 0
                  ? "bg-amber-50 text-amber-700"
                  : line.discrepancy < 0
                    ? "bg-red-50 text-red-700"
                    : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {differenceDescription(line.discrepancy)}{" "}
              {differenceLabel(line.discrepancy)}
            </span>
          </div>

          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[#9298b4]">Theoretical quantity</dt>
              <dd className="mt-0.5 font-medium text-[#343b60]">
                {line.systemQty}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#9298b4]">Counted quantity</dt>
              <dd className="mt-0.5 font-medium text-[#343b60]">
                {line.countedQty ?? "Not counted"}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#9298b4]">Difference</dt>
              <dd
                className={`mt-0.5 font-semibold ${differenceClass(
                  line.discrepancy,
                )}`}
              >
                {differenceLabel(line.discrepancy)}
              </dd>
            </div>

            <div>
              <dt className="text-xs text-[#9298b4]">Justification</dt>
              <dd className="mt-0.5 font-medium text-[#343b60]">
                {line.justification || "—"}
              </dd>
            </div>
          </dl>

          {line.discrepancy !== 0 && !line.justification && (
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-700">
              This discrepancy has no justification yet. Add one before
              validating the count.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

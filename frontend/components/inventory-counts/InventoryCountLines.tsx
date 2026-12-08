"use client";

import { useEffect, useState } from "react";
import { updateCountLine } from "@/lib/api";
import RoleGate from "@/components/RoleGate";
import { AlertCircle, CheckCircle2 } from "lucide-react";

export interface InventoryCountLine {
  id: number;
  inventoryCountId: number;
  productId: number;
  systemQty: number;
  countedQty: number | null;
  discrepancy: number;
  justification: string | null;
  product?: {
    id: number;
    name: string;
    reference?: string;
  } | null;
}

interface InventoryCountLinesProps {
  lines: InventoryCountLine[];
  refresh: () => Promise<void>;
  readOnly?: boolean;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const response = (
      error as {
        response?: { data?: { message?: string | string[] } };
      }
    ).response;

    const message = response?.data?.message;

    if (Array.isArray(message)) {
      return message.join(" ");
    }

    if (typeof message === "string" && message.trim()) {
      return message;
    }
  }

  return fallback;
}

function productLabel(line: InventoryCountLine): string {
  return line.product?.name ?? "Produit inconnu";
}

function productReference(line: InventoryCountLine): string | null {
  return line.product?.reference ?? null;
}

function differenceClass(difference: number): string {
  if (difference > 0) {
    return "text-amber-600";
  }

  if (difference < 0) {
    return "text-red-600";
  }

  return "text-[#6b7194]";
}

function formatDifference(difference: number): string {
  if (difference > 0) {
    return `+${difference}`;
  }

  return String(difference);
}

export default function InventoryCountLines({
  lines,
  refresh,
  readOnly = false,
}: InventoryCountLinesProps) {
  if (lines.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[#d9dcef] bg-[#fafaff] p-8 text-center">
        <p className="text-sm text-[#6b7194]">
          Aucun produit n’a été enregistré pour cet inventaire.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {lines.map((line) => (
        <LineItem
          key={line.id}
          line={line}
          refresh={refresh}
          readOnly={readOnly}
        />
      ))}
    </div>
  );
}

function LineItem({
  line,
  refresh,
  readOnly,
}: {
  line: InventoryCountLine;
  refresh: () => Promise<void>;
  readOnly: boolean;
}) {
  const [qty, setQty] = useState<number | "">(line.countedQty ?? "");
  const [justification, setJustification] = useState(
    line.justification ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    // The editor mirrors the latest persisted line returned from the API.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setQty(line.countedQty ?? "");
    setJustification(line.justification ?? "");
  }, [line.countedQty, line.justification]);

  async function save() {
    setError("");
    setSuccess("");

    if (qty === "" || !Number.isInteger(qty) || qty < 0) {
      setError("Saisissez un nombre entier supérieur ou égal à 0.");
      return;
    }

    const normalizedJustification = justification.trim();
    const difference = qty - line.systemQty;

    if (difference !== 0 && !normalizedJustification) {
      setError("Une justification est obligatoire en cas d'écart non nul.");
      return;
    }

    setSaving(true);

    try {
      await updateCountLine(line.id, {
        countedQty: qty,
        justification: normalizedJustification,
      });
      setSuccess("Quantité comptée enregistrée.");
      await refresh();
    } catch (saveError) {
      console.error("UPDATE INVENTORY COUNT LINE ERROR:", saveError);
      setError(
        getErrorMessage(
          saveError,
          "Impossible d'enregistrer cette ligne. Veuillez vérifier les valeurs et réessayer.",
        ),
      );
    } finally {
      setSaving(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-[#e9ebf5] bg-white px-3 py-2 text-sm text-[#0f1535] outline-none focus-visible:outline-2 focus-visible:outline-[#6d5ef0] transition placeholder:text-[#9298b4] focus:border-[#6d5ef0] disabled:cursor-not-allowed disabled:opacity-60";

  const reference = productReference(line);

  return (
    <div className="rounded-xl border border-[#e9ebf5] bg-[#fafaff] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#0f1535]">
            {productLabel(line)}
          </p>
          {reference && (
            <p className="mt-0.5 text-xs text-[#9298b4]">{reference}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <p className="text-[#6b7194]">
            Théorique :{" "}
            <span className="font-medium text-[#343b60]">
              {line.systemQty}
            </span>
          </p>
          <p className="text-[#6b7194]">
            Compté :{" "}
            <span className="font-medium text-[#343b60]">
              {line.countedQty ?? "Non compté"}
            </span>
          </p>
          <p className={`font-semibold ${differenceClass(line.discrepancy)}`}>
            Écart : {formatDifference(line.discrepancy)}
          </p>
        </div>
      </div>

      {readOnly ? (
        <ReadOnlyValues line={line} />
      ) : (
        <RoleGate
          allowedRoles={["ADMIN", "STOCK_MANAGER"]}
          fallback={<ReadOnlyValues line={line} />}
        >
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-start">
            <input
              className={`${inputClass} sm:max-w-[180px]`}
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={qty}
              disabled={saving}
              onChange={(event) => {
                const value = event.target.value;
                setQty(value === "" ? "" : Number(value));
                setError("");
                setSuccess("");
              }}
              placeholder="Quantité comptée"
              aria-label={`Quantité comptée pour ${productLabel(line)}`}
            />

            <input
              className={`${inputClass} sm:flex-1`}
              value={justification}
              disabled={saving}
              onChange={(event) => {
                setJustification(event.target.value);
                setError("");
                setSuccess("");
              }}
              placeholder="Justification (obligatoire en cas d’écart)"
              aria-label={`Justification pour ${productLabel(line)}`}
            />

            <button
              type="button"
              disabled={saving}
              className="rounded-xl bg-[#6d5ef0] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#5b4ce0] disabled:cursor-not-allowed disabled:opacity-50"
              onClick={() => {
                void save();
              }}
            >
              {saving ? "Enregistrement…" : "Enregistrer la ligne"}
            </button>
          </div>
        </RoleGate>
      )}

      {error && (
        <p className="mt-3 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-700">
          <AlertCircle size={16} className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {success && (
        <p className="mt-3 flex items-center gap-2 text-sm text-emerald-600">
          <CheckCircle2 size={16} />
          {success}
        </p>
      )}
    </div>
  );
}

function ReadOnlyValues({ line }: { line: InventoryCountLine }) {
  return (
    <div className="mt-3 grid gap-2 rounded-lg border border-[#e9ebf5] bg-white p-3 text-sm sm:grid-cols-2">
      <p className="text-[#6b7194]">
        Quantité comptée :{" "}
        <span className="font-medium text-[#343b60]">
          {line.countedQty ?? "Non compté"}
        </span>
      </p>
      <p className="text-[#6b7194]">
        Justification :{" "}
        <span className="font-medium text-[#343b60]">
          {line.justification || "—"}
        </span>
      </p>
    </div>
  );
}

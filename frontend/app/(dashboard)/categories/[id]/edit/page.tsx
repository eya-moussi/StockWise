"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import api from "@/lib/api";

export default function EditCategoryPage() {
  const params = useParams();
  const router = useRouter();
  const id = params.id as string;

  const [name, setName] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const loadCategory = async () => {
      try {
        const response = await api.get(`/product-categories/${id}`);
        setName(response.data.name);
      } catch (err) {
        console.error("Failed to load category:", err);
        setError("Impossible de charger la catégorie.");
      } finally {
        setLoading(false);
      }
    };

    void loadCategory();
  }, [id]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!name.trim()) {
      setError("Le nom de la catégorie est obligatoire.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      await api.patch(`/product-categories/${id}`, {
        name: name.trim(),
      });
      router.push("/categories");
    } catch (err) {
      console.error("Update category error:", err);
      setError("Impossible de modifier la catégorie.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-lg">
        <div className="rounded-2xl border border-[#e6e8eb] bg-white p-8 shadow-sm">
          <div className="h-6 w-40 motion-safe:animate-pulse rounded bg-[#eef0f7]" />
          <p className="mt-4 text-sm text-[#9298b4]">Chargement de la catégorie…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#17212b]">
          Modifier la catégorie
        </h1>
      </div>

      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm"
      >
        <div>
          <label
            htmlFor="category-name"
            className="mb-2 block text-sm font-medium text-[#2f3b46]"
          >
            Nom de la catégorie
          </label>

          <input
            id="category-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={100}
            className="w-full rounded-xl border border-[#e6e8eb] bg-[#fafaff] px-4 py-3 text-sm text-[#17212b] outline-none focus-visible:outline-2 focus-visible:outline-[#1f5f5b] focus:border-[#1f5f5b]"
            placeholder="Nom de la catégorie"
          />
        </div>

        {error && <p className="mt-3 text-sm text-red-600">{error}</p>}

        <div className="mt-6 flex flex-wrap gap-3 border-t border-[#e6e8eb] pt-5">
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-[#1f5f5b] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5b4ce0] disabled:opacity-50"
          >
            {saving ? "Enregistrement…" : "Enregistrer les modifications"}
          </button>

          <button
            type="button"
            onClick={() => router.push("/categories")}
            className="rounded-xl border border-[#e6e8eb] px-5 py-2.5 text-sm font-medium text-[#2f3b46] transition hover:bg-[#f6f7f8]"
          >
            Annuler
          </button>
        </div>
      </form>
    </div>
  );
}

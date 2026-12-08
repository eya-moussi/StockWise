import InventoryCountForm from "@/components/inventory-counts/InventoryCountForm";

export default function Page() {
  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight text-[#17212b]">
          Inventaire physique
        </h1>

        <p className="mt-2 text-sm text-[#5f6b76]">
          Créez un inventaire physique et enregistrez les quantités constatées.
        </p>
      </div>

      <div className="rounded-2xl border border-[#e6e8eb] bg-white p-6 shadow-sm">
        <InventoryCountForm />
      </div>
    </div>
  );
}

interface PaginationProps {
  page: number;
  totalPages: number;
  totalItems: number;
  itemLabel: string;
  onPageChange: (page: number) => void;
}

export default function Pagination({
  page,
  totalPages,
  totalItems,
  itemLabel,
  onPageChange,
}: PaginationProps) {
  const safeTotalPages = Math.max(totalPages, 1);

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-[#5f6b76]">
        {totalItems} {itemLabel}
      </p>

      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="rounded-lg border border-[#e6e8eb] bg-white px-4 py-2 text-sm font-medium text-[#2f3b46] hover:bg-[#f8f8fd] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Précédent
        </button>

        <span className="text-sm text-[#5f6b76]">
          Page <strong className="text-[#17212b]">{page}</strong> sur{" "}
          <strong className="text-[#17212b]">{safeTotalPages}</strong>
        </span>

        <button
          type="button"
          disabled={page >= safeTotalPages}
          onClick={() => onPageChange(page + 1)}
          className="rounded-lg border border-[#e6e8eb] bg-white px-4 py-2 text-sm font-medium text-[#2f3b46] hover:bg-[#f8f8fd] disabled:cursor-not-allowed disabled:opacity-40"
        >
          Suivant
        </button>
      </div>
    </div>
  );
}

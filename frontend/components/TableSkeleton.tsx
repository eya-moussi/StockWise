type TableSkeletonProps = {
  columns: string[];
};

export default function TableSkeleton({ columns }: TableSkeletonProps) {
  return (
    <div
      className="overflow-hidden rounded-2xl border border-[#e6e8eb] bg-white shadow-sm"
      role="status"
      aria-label="Chargement des données"
    >
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead className="bg-[#f8f8fd]">
            <tr className="border-b border-[#e6e8eb] text-left text-xs font-semibold uppercase tracking-wide text-[#9298b4]">
              {columns.map((column) => (
                <th key={column} className="px-6 py-4">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 5 }, (_, row) => (
              <tr key={row} className="border-b border-[#f0f1f8] last:border-0">
                {columns.map((column) => (
                  <td key={column} className="px-6 py-5">
                    <div className="h-4 rounded bg-[#eef0f7] motion-safe:animate-pulse" />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span className="sr-only">Chargement…</span>
    </div>
  );
}

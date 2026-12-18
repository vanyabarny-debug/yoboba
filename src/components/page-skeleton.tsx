export function HomeSkeleton() {
  return (
    <div className="min-h-screen bg-page" aria-busy="true" aria-label="загрузка">
      <div className="page-shell py-4">
        {/* шапка */}
        <div className="flex items-center justify-between gap-4 pb-5">
          <div className="skeleton h-8 w-28 rounded-full" />
          <div className="flex items-center gap-2">
            <div className="skeleton h-9 w-24 rounded-full" />
            <div className="skeleton h-9 w-9 rounded-full" />
          </div>
        </div>

        {/* новости / акции */}
        <div className="skeleton mb-3 h-6 w-40 rounded-lg" />
        <div className="flex gap-3 overflow-hidden pb-6">
          {[0, 1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="skeleton w-[116px] sm:w-[188px] aspect-[4/5] flex-shrink-0 rounded-[20px]"
            />
          ))}
        </div>

        {/* категории */}
        <div className="flex gap-2 overflow-hidden pb-5">
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton h-9 w-24 flex-shrink-0 rounded-full" />
          ))}
        </div>

        {/* сетка меню */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
            <div key={i} className="rounded-card bg-white p-3">
              <div className="skeleton aspect-square w-full rounded-2xl" />
              <div className="skeleton mt-3 h-4 w-3/4 rounded-md" />
              <div className="skeleton mt-2 h-3.5 w-1/2 rounded-md" />
              <div className="skeleton mt-3 h-9 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

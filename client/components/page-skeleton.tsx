/** Instant placeholder shown while a page's data loads, so navigation feels immediate. */
export function PageSkeleton() {
  const block = "animate-pulse rounded-lg bg-muted"
  return (
    <div className="flex flex-col gap-6" aria-busy="true" aria-label="Loading">
      <div className="flex flex-col gap-2">
        <div className={`${block} h-7 w-56`} />
        <div className={`${block} h-4 w-80 max-w-full`} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${block} h-24`} />
        ))}
      </div>
      <div className={`${block} h-64`} />
      <div className={`${block} h-40`} />
    </div>
  )
}

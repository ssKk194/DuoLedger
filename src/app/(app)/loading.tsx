export default function AppLoading() {
  return (
    <div className="animate-fade-in space-y-6">
      <div className="h-20 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950" />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-28 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950"
          />
        ))}
      </div>
      <div className="h-64 rounded-xl border border-slate-200/80 bg-white dark:border-slate-800 dark:bg-slate-950" />
    </div>
  );
}

/**
 * Horizontal bar list for dashboard breakdowns.
 *
 * A bar list rather than a pie: these are counts across 5–10 named categories,
 * where the questions are "which is biggest" and "how do two compare" — both of
 * which a shared baseline answers and angles do not. It also needs no charting
 * dependency and stays readable at a tile's width.
 */
export function BarList({ points }: { points: Array<{ label: string; value: number }> }) {
  if (points.length === 0) {
    return <p className="font-sans text-sm text-fg-subtle">No data yet.</p>;
  }

  const max = Math.max(...points.map((p) => p.value), 1);
  const total = points.reduce((sum, p) => sum + p.value, 0);

  return (
    <ul className="space-y-2">
      {points.map((point) => (
        <li key={point.label}>
          <div className="mb-1 flex items-baseline justify-between gap-2">
            <span className="font-sans text-xs capitalize text-fg-muted">{point.label.toLowerCase()}</span>
            <span className="font-mono text-xs tabular-nums text-fg">
              {point.value.toLocaleString()}
              <span className="ml-1 text-fg-subtle">{total > 0 ? `${Math.round((point.value / total) * 100)}%` : ""}</span>
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-brand-500" style={{ width: `${(point.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

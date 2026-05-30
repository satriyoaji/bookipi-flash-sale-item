import { cn } from '../utils/formatters';

interface StockMeterProps {
  remaining: number;
  total: number;
}

export function StockMeter({ remaining, total }: StockMeterProps) {
  const pct = total > 0 ? Math.max(0, Math.min(100, (remaining / total) * 100)) : 0;
  const low = pct <= 20;
  const mid = pct > 20 && pct <= 50;

  return (
    <div className="w-full">
      <div className="mb-2 flex items-center justify-between text-sm">
        <span className="font-semibold uppercase tracking-wider text-muted">
          Stock remaining
        </span>
        <span
          className={cn(
            'font-mono font-bold tabular-nums',
            low ? 'text-danger' : mid ? 'text-primary' : 'text-success',
          )}
        >
          {remaining} / {total}
        </span>
      </div>
      <div className="h-3 w-full overflow-hidden rounded-full bg-surface-2">
        <div
          className={cn(
            'h-full rounded-full transition-all duration-500 ease-out',
            low ? 'bg-danger' : mid ? 'bg-primary' : 'bg-success',
          )}
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuenow={remaining}
          aria-valuemin={0}
          aria-valuemax={total}
        />
      </div>
      {low && remaining > 0 && (
        <p className="mt-2 animate-pulse text-center text-sm font-semibold text-danger">
          Almost gone — hurry!
        </p>
      )}
    </div>
  );
}

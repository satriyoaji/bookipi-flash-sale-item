import { useEffect, useState } from 'react';
import { diffToParts, pad2 } from '../utils/formatters';

interface CountdownTimerProps {
  targetIso: string;
  label: string;
  onComplete?: () => void;
}

export function CountdownTimer({ targetIso, label, onComplete }: CountdownTimerProps) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { hours, minutes, seconds, totalMs } = diffToParts(targetIso, now);

  useEffect(() => {
    if (totalMs <= 0) onComplete?.();
  }, [totalMs, onComplete]);

  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted">
        {label}
      </span>
      <div className="flex items-end gap-2 font-mono text-5xl font-bold tabular-nums sm:text-6xl">
        <TimeUnit value={pad2(hours)} unit="hrs" />
        <span className="pb-6 text-primary">:</span>
        <TimeUnit value={pad2(minutes)} unit="min" />
        <span className="pb-6 text-primary">:</span>
        <TimeUnit value={pad2(seconds)} unit="sec" />
      </div>
    </div>
  );
}

function TimeUnit({ value, unit }: { value: string; unit: string }) {
  return (
    <div className="flex flex-col items-center">
      <span className="rounded-lg bg-surface-2 px-3 py-1 text-primary">{value}</span>
      <span className="mt-1 text-[10px] uppercase tracking-widest text-muted">
        {unit}
      </span>
    </div>
  );
}

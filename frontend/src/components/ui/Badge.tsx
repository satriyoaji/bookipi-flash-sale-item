import { ReactNode } from 'react';
import { cn } from '../../utils/formatters';

type Tone = 'neutral' | 'active' | 'upcoming' | 'ended' | 'sold_out';

const tones: Record<Tone, string> = {
  neutral: 'bg-neutral-800 text-neutral-300',
  active: 'bg-success/15 text-success border border-success/30',
  upcoming: 'bg-primary/15 text-primary border border-primary/30',
  ended: 'bg-neutral-800 text-neutral-400 border border-neutral-700',
  sold_out: 'bg-danger/15 text-danger border border-danger/30',
};

interface BadgeProps {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}

export function Badge({ tone = 'neutral', children, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider',
        tones[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

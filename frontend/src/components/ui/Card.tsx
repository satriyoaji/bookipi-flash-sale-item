import { HTMLAttributes } from 'react';
import { cn } from '../../utils/formatters';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-neutral-800 bg-surface/80 backdrop-blur-sm shadow-xl shadow-black/40',
        className,
      )}
      {...props}
    />
  );
}

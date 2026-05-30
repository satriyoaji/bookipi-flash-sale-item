import { InputHTMLAttributes, forwardRef } from 'react';
import { cn } from '../../utils/formatters';

export const Input = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full rounded-xl border border-neutral-700 bg-surface-2 px-4 py-3.5 text-base text-fg',
      'placeholder:text-neutral-500',
      'focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/30',
      'disabled:opacity-50 disabled:cursor-not-allowed',
      className,
    )}
    {...props}
  />
));
Input.displayName = 'Input';

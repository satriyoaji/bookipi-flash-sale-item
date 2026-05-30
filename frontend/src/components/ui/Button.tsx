import { ButtonHTMLAttributes, forwardRef } from 'react';
import { cn } from '../../utils/formatters';

type Variant = 'primary' | 'ghost' | 'success';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
}

const variants: Record<Variant, string> = {
  primary:
    'bg-primary text-black hover:bg-orange-400 focus-visible:ring-primary disabled:bg-neutral-700 disabled:text-neutral-400',
  success:
    'bg-success text-black hover:bg-green-400 focus-visible:ring-success',
  ghost:
    'bg-transparent border border-neutral-700 text-fg hover:bg-surface-2 focus-visible:ring-neutral-500',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', ...props }, ref) => (
    <button
      ref={ref}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl px-6 py-3.5 text-base font-bold uppercase tracking-wide transition-all',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-bg',
        'disabled:cursor-not-allowed',
        variants[variant],
        className,
      )}
      {...props}
    />
  ),
);
Button.displayName = 'Button';

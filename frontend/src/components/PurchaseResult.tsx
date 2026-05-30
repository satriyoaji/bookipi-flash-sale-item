import { CheckCircle2, XCircle, AlertTriangle, Clock, Loader2 } from 'lucide-react';
import { ReactNode } from 'react';
import { cn } from '../utils/formatters';

export type ResultKind =
  | 'confirmed'
  | 'queued'
  | 'pending'
  | 'sold_out'
  | 'already'
  | 'not_active'
  | 'rate_limited'
  | 'error';

interface ResultConfig {
  icon: ReactNode;
  title: string;
  message: string;
  className: string;
}

const configs: Record<ResultKind, ResultConfig> = {
  confirmed: {
    icon: <CheckCircle2 className="h-8 w-8" />,
    title: "You're in!",
    message: 'You secured your item. A confirmation has been recorded.',
    className: 'border-success/40 bg-success/10 text-success',
  },
  queued: {
    icon: <Loader2 className="h-8 w-8 animate-spin" />,
    title: 'Processing your order…',
    message: 'Your request is in the queue. Hang tight — confirming now.',
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  pending: {
    icon: <Loader2 className="h-8 w-8 animate-spin" />,
    title: 'Almost there…',
    message: 'Finalizing your purchase. This usually takes a moment.',
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  sold_out: {
    icon: <XCircle className="h-8 w-8" />,
    title: 'Sold out',
    message: 'You were milliseconds too late — every item is gone.',
    className: 'border-danger/40 bg-danger/10 text-danger',
  },
  already: {
    icon: <AlertTriangle className="h-8 w-8" />,
    title: 'Already secured',
    message: 'You already purchased this item. One per customer!',
    className: 'border-primary/40 bg-primary/10 text-primary',
  },
  not_active: {
    icon: <Clock className="h-8 w-8" />,
    title: "Sale isn't open",
    message: "The sale hasn't started yet — or it has already ended.",
    className: 'border-neutral-700 bg-surface-2 text-muted',
  },
  rate_limited: {
    icon: <AlertTriangle className="h-8 w-8" />,
    title: 'Slow down',
    message: 'Too many attempts. Please wait a few seconds and try again.',
    className: 'border-danger/40 bg-danger/10 text-danger',
  },
  error: {
    icon: <XCircle className="h-8 w-8" />,
    title: 'Something went wrong',
    message: 'We could not process your request. Please try again.',
    className: 'border-danger/40 bg-danger/10 text-danger',
  },
};

interface PurchaseResultProps {
  kind: ResultKind;
  detail?: string;
}

export function PurchaseResult({ kind, detail }: PurchaseResultProps) {
  const cfg = configs[kind];
  return (
    <div
      className={cn(
        'flex items-start gap-4 rounded-2xl border p-5 text-left',
        cfg.className,
      )}
      role="status"
      aria-live="polite"
    >
      <div className="shrink-0">{cfg.icon}</div>
      <div>
        <p className="text-lg font-bold">{cfg.title}</p>
        <p className="mt-0.5 text-sm opacity-90">{detail ?? cfg.message}</p>
      </div>
    </div>
  );
}

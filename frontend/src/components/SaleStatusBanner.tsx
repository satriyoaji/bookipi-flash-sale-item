import { Flame, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { Badge } from './ui/Badge';
import { CountdownTimer } from './CountdownTimer';
import { StockMeter } from './StockMeter';
import { SaleStatus } from '../types/api.types';

interface SaleStatusBannerProps {
  sale: SaleStatus;
  onCountdownComplete?: () => void;
}

const statusLabels: Record<SaleStatus['status'], string> = {
  upcoming: 'Starting Soon',
  active: 'Live Now',
  ended: 'Ended',
  sold_out: 'Sold Out',
};

export function SaleStatusBanner({ sale, onCountdownComplete }: SaleStatusBannerProps) {
  const badgeTone = sale.status;

  return (
    <div className="flex flex-col items-center gap-6 text-center">
      <div className="flex items-center justify-between gap-4 self-stretch">
        <div className="flex items-center gap-2 text-primary">
          <Flame className="h-6 w-6" />
          <span className="text-sm font-black uppercase tracking-[0.25em]">
            Flash Sale
          </span>
        </div>
        <Badge tone={badgeTone}>
          {sale.status === 'active' && <CheckCircle2 className="h-3.5 w-3.5" />}
          {sale.status === 'upcoming' && <Clock className="h-3.5 w-3.5" />}
          {(sale.status === 'ended' || sale.status === 'sold_out') && (
            <XCircle className="h-3.5 w-3.5" />
          )}
          {statusLabels[sale.status]}
        </Badge>
      </div>

      <div>
        <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
          {sale.productName}
        </h1>
        <p className="mt-1 text-sm text-muted">One per customer. No exceptions.</p>
      </div>

      {sale.status === 'upcoming' && (
        <CountdownTimer
          targetIso={sale.startTime}
          label="Sale starts in"
          onComplete={onCountdownComplete}
        />
      )}
      {sale.status === 'active' && (
        <CountdownTimer
          targetIso={sale.endTime}
          label="Sale ends in"
          onComplete={onCountdownComplete}
        />
      )}

      {sale.status !== 'upcoming' && (
        <div className="w-full max-w-md">
          <StockMeter remaining={sale.stockRemaining} total={sale.totalStock} />
        </div>
      )}
    </div>
  );
}

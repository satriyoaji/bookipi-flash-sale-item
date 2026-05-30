import { useMemo } from 'react';
import { AlertCircle } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { Spinner } from '../components/ui/Spinner';
import { SaleStatusBanner } from '../components/SaleStatusBanner';
import { PurchaseForm } from '../components/PurchaseForm';
import { PurchaseResult, ResultKind } from '../components/PurchaseResult';
import { useSaleStatus } from '../hooks/useSaleStatus';
import { usePurchase } from '../hooks/usePurchase';
import { usePurchaseStatus } from '../hooks/usePurchaseStatus';
import { useAppStore } from '../store/useAppStore';

const errorCodeToKind: Record<string, ResultKind> = {
  SOLD_OUT: 'sold_out',
  ALREADY_PURCHASED: 'already',
  SALE_NOT_ACTIVE: 'not_active',
  NO_ACTIVE_SALE: 'not_active',
  RATE_LIMITED: 'rate_limited',
};

export function FlashSalePage() {
  const { data: sale, isLoading, isError, refetch } = useSaleStatus();
  const { userId, setUserId, purchaseAttempted } = useAppStore();

  const purchase = usePurchase(sale?.saleId);

  // In async mode the POST returns 202 'queued'; poll for the final outcome.
  const isQueued = purchase.data?.status === 'queued';
  const statusPoll = usePurchaseStatus(userId, sale?.saleId, isQueued);

  const result = useMemo<{ kind: ResultKind; detail?: string } | null>(() => {
    if (purchase.isError && purchase.error) {
      const kind = errorCodeToKind[purchase.error.code] ?? 'error';
      return { kind, detail: kind === 'error' ? purchase.error.message : undefined };
    }
    if (purchase.data?.status === 'confirmed') return { kind: 'confirmed' };
    if (isQueued) {
      const polled = statusPoll.data?.status;
      if (polled === 'confirmed') return { kind: 'confirmed' };
      if (polled === 'failed') {
        return { kind: 'error', detail: statusPoll.data?.message };
      }
      if (polled === 'not_purchased') return { kind: 'sold_out' };
      return { kind: 'pending' };
    }
    return null;
  }, [purchase.isError, purchase.error, purchase.data, isQueued, statusPoll.data]);

  const secured =
    purchase.data?.status === 'confirmed' || statusPoll.data?.status === 'confirmed';

  const saleActive = sale?.status === 'active' && sale.stockRemaining > 0;
  const disabledReason =
    sale?.status === 'upcoming'
      ? 'Sale starts soon — get ready!'
      : sale?.status === 'ended'
        ? 'This sale has ended.'
        : sale?.status === 'sold_out' || (sale && sale.stockRemaining <= 0)
          ? 'Every item has been claimed.'
          : undefined;

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center gap-6 px-4 py-10">
      {isLoading && (
        <div className="flex flex-col items-center gap-3 text-muted">
          <Spinner className="h-8 w-8 text-primary" />
          <p>Loading sale…</p>
        </div>
      )}

      {isError && (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <AlertCircle className="h-10 w-10 text-danger" />
          <div>
            <p className="text-lg font-bold">Can&apos;t load the sale</p>
            <p className="mt-1 text-sm text-muted">
              The server may be starting up. Seed a sale via the admin API, then retry.
            </p>
          </div>
          <button
            onClick={() => void refetch()}
            className="text-sm font-semibold text-primary underline"
          >
            Try again
          </button>
        </Card>
      )}

      {sale && (
        <>
          <Card className="p-7">
            <SaleStatusBanner sale={sale} onCountdownComplete={() => void refetch()} />
          </Card>

          <Card className="flex flex-col gap-4 p-7">
            <PurchaseForm
              userId={userId}
              onUserIdChange={setUserId}
              onSubmit={() => purchase.mutate(userId)}
              disabled={!saleActive || secured}
              isSubmitting={purchase.isPending || (isQueued && result?.kind === 'pending')}
              alreadySecured={secured}
              disabledReason={disabledReason}
            />

            {result && purchaseAttempted && (
              <PurchaseResult kind={result.kind} detail={result.detail} />
            )}
          </Card>

          {/*here if we need to show current Purchase Mode status */}
          {/*<p className="text-center text-xs text-muted">*/}
          {/*  Mode: <span className="font-mono text-primary">{purchase.data?.mode ?? 'sync'}</span>*/}
          {/*  {' · '}Stock and status refresh automatically.*/}
          {/*</p>*/}
        </>
      )}
    </main>
  );
}

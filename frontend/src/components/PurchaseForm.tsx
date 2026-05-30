import { FormEvent } from 'react';
import { ShoppingCart, PartyPopper } from 'lucide-react';
import { Button } from './ui/Button';
import { Input } from './ui/Input';
import { Spinner } from './ui/Spinner';

interface PurchaseFormProps {
  userId: string;
  onUserIdChange: (v: string) => void;
  onSubmit: () => void;
  disabled: boolean;
  isSubmitting: boolean;
  alreadySecured: boolean;
  disabledReason?: string;
}

export function PurchaseForm({
  userId,
  onUserIdChange,
  onSubmit,
  disabled,
  isSubmitting,
  alreadySecured,
  disabledReason,
}: PurchaseFormProps) {
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!disabled && !isSubmitting && userId.trim().length >= 3) onSubmit();
  };

  if (alreadySecured) {
    return (
      <Button variant="success" className="w-full" disabled>
        <PartyPopper className="h-5 w-5" />
        You&apos;re in!
      </Button>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <label htmlFor="userId" className="text-sm font-semibold text-muted">
        Enter your email or username
      </label>
      <Input
        id="userId"
        name="userId"
        placeholder="you@example.com"
        value={userId}
        onChange={(e) => onUserIdChange(e.target.value)}
        disabled={isSubmitting}
        autoComplete="username"
        minLength={3}
        maxLength={100}
        required
      />
      <Button
        type="submit"
        className="w-full animate-pulse-glow"
        disabled={disabled || isSubmitting || userId.trim().length < 3}
      >
        {isSubmitting ? (
          <>
            <Spinner /> Securing…
          </>
        ) : (
          <>
            <ShoppingCart className="h-5 w-5" />
            Buy Now — One Per User
          </>
        )}
      </Button>
      {disabled && disabledReason && (
        <p className="text-center text-sm text-muted">{disabledReason}</p>
      )}
    </form>
  );
}

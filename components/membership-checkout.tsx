import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { Locale } from '@/lib/i18n';
import { checkoutErrorText, membershipCheckoutMessages, type CheckoutFailure } from '@/locales/membership-checkout-messages';
import s from './membership-panel.module.css';

type Notice = 'unavailable' | 'missingCheckout' | 'noOrders' | { failure: CheckoutFailure };

export function MembershipCheckout({ accountId, canPurchase, priceMinor, isCurrent, locale }:
  { accountId: string; canPurchase: boolean; priceMinor: number; isCurrent: () => boolean; locale: Locale }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const copy = membershipCheckoutMessages[locale];
  const [notice, setNotice] = useState<Notice | null>(null);
  async function interact(pay: boolean) {
    if (busy || !isCurrent()) return;
    setBusy(true);
    setNotice(null);
    const headers = { 'X-Shike-Expected-Account': accountId };
    try {
      const response = await fetch('/api/payments/orders', pay ? {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'mobile' : 'desktop' }),
      } : { headers, cache: 'no-store' });
      const result = await response.json() as CheckoutFailure & { checkoutUrl?: string; order?: { id: string } };
      if (!isCurrent()) return;
      if (!response.ok) {
        setNotice({ failure: { code: result?.code, error: result?.error } });
        return;
      }
      if (pay && result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else if (pay) setNotice('missingCheckout');
      else if (result.order) router.push('/payments/result?' + new URLSearchParams({ order: result.order.id }));
      else setNotice('noOrders');
    } catch {
      if (isCurrent()) setNotice('unavailable');
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  const message = typeof notice === 'string' ? copy[notice] : notice ? checkoutErrorText(locale, notice.failure) : '';
  return <div>
    <h3>{copy.title}</h3>
    <p>{copy.terms(priceMinor)}</p>
    <div className={s.paymentActions}>
      {canPurchase && <button type="button" className="primary" disabled={busy} onClick={() => void interact(true)}>{copy.purchase}</button>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void interact(false)}>{copy.latestOrder}</button>
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}

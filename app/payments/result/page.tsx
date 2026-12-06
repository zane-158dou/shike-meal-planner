'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useI18n } from '@/components/i18n-provider';
import s from '../../../components/membership-panel.module.css';

const statuses = ['pending', 'paid', 'cancelled', 'expired', 'failed', 'refunded'] as const;
type OrderMessage = typeof statuses[number] | 'signIn' | 'notFound' | 'checking' | 'unavailable';
function knownStatus(status: string): status is typeof statuses[number] {
  return statuses.some(value => value === status);
}

async function readOrderStatus(order: string, signal: AbortSignal): Promise<OrderMessage> {
  try {
    const endpoint = '/api/payments/orders?' + new URLSearchParams({ order });
    const response = await fetch(endpoint, { cache: 'no-store', signal });
    if (response.status === 401) return 'signIn';
    if (response.status === 404) return 'notFound';
    if (response.ok) {
      const { order: current } = await response.json() as { order?: { status: string } };
      return current && knownStatus(current.status) ? current.status : 'checking';
    }
  } catch {
    // The caller discards the result of an aborted request.
  }
  return 'unavailable';
}

function OrderStatus({ order }: { order: string }) {
  const { t } = useI18n();
  const [message, setMessage] = useState<OrderMessage | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void readOrderStatus(order, controller.signal).then(result => {
      if (!controller.signal.aborted) setMessage(result);
    });
    return () => controller.abort();
  }, [order, attempt]);

  function retry() {
    setMessage(null);
    setAttempt(value => value + 1);
  }

  return <>
    <p role="status">{t(`payment.${message ?? 'loading'}`)}</p>
    <p className={s.orderReference}>{t('payment.reference', { order })}</p>
    <button type="button" className="secondary" disabled={message === null} onClick={retry}>{t('payment.retry')}</button>
  </>;
}

function PaymentOrderResult() {
  const { t } = useI18n();
  const order = useSearchParams()?.get('order');
  if (!order || !/^[0-9a-f]{32}$/.test(order)) {
    return <p role="status">{t('payment.startInShike')}</p>;
  }
  return <OrderStatus key={order} order={order} />;
}

export default function PaymentResult() {
  const { t } = useI18n();
  const router = useRouter();
  return <main className={s.paymentResult}>
    <section className={s.card}>
      <h1>{t('payment.resultTitle')}</h1>
      <Suspense fallback={<p role="status">{t('payment.loading')}</p>}>
        <PaymentOrderResult />
      </Suspense>
      <div className={s.paymentActions}>
        <Link href="/" prefetch={false} onNavigate={event => {
          // Use the mounted app router instead of Vinext's lazy Link navigation.
          event.preventDefault();
          router.push('/');
        }}>{t('payment.back')}</Link>
      </div>
    </section>
  </main>;
}

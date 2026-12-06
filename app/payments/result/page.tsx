'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import s from '../../../components/membership-panel.module.css';

const statusMessages: Record<string, string> = {
  pending: '支付宝尚未确认付款。付款后可以重新查询。',
  paid: '付款已确认，Plus 会员已开通。',
  cancelled: '支付宝已关闭这笔订单。',
  expired: '这笔订单已过期。',
  failed: '这笔付款需要人工核对，请保留订单号。',
  refunded: '这笔订单已全额退款。',
};
const loadingMessage = '正在查询订单状态…';

async function readOrderStatus(order: string, signal: AbortSignal) {
  try {
    const endpoint = '/api/payments/orders?' + new URLSearchParams({ order });
    const response = await fetch(endpoint, { cache: 'no-store', signal });
    if (response.status === 401) return '请先返回食刻并登录购买时使用的账号，再查询订单。';
    if (response.status === 404) return '当前账户下未找到此订单。';
    if (response.ok) {
      const { order: current } = await response.json() as { order?: { status: string } };
      return statusMessages[current?.status ?? ''] ?? '订单正在核对中。';
    }
  } catch {
    // The caller discards the result of an aborted request.
  }
  return '暂时无法核对订单，请稍后重新查询。';
}

function OrderStatus({ order }: { order: string }) {
  const [message, setMessage] = useState<string | null>(null);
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
    <p role="status">{message ?? loadingMessage}</p>
    <p className={s.orderReference}>订单号 {order}</p>
    <button type="button" className="secondary" disabled={message === null} onClick={retry}>重新查询</button>
  </>;
}

function PaymentOrderResult() {
  const order = useSearchParams()?.get('order');
  if (!order || !/^[0-9a-f]{32}$/.test(order)) {
    return <p role="status">请从食刻的会员页面发起付款或查看最近订单。</p>;
  }
  return <OrderStatus key={order} order={order} />;
}

export default function PaymentResult() {
  const router = useRouter();
  return <main className={s.paymentResult}>
    <section className={s.card}>
      <h1>支付宝付款结果</h1>
      <Suspense fallback={<p role="status">{loadingMessage}</p>}>
        <PaymentOrderResult />
      </Suspense>
      <div className={s.paymentActions}>
        <Link href="/" prefetch={false} onNavigate={event => {
          // Use the mounted app router instead of Vinext's lazy Link navigation.
          event.preventDefault();
          router.push('/');
        }}>返回食刻</Link>
      </div>
    </section>
  </main>;
}

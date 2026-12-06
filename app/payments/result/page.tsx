'use client';

import { useCallback, useEffect, useState } from 'react';
import s from '../../../components/membership-panel.module.css';

const statusMessages: Record<string, string> = {
  pending: '支付宝尚未确认付款。付款后可以重新查询。',
  paid: '付款已确认，Plus 会员已开通。',
  cancelled: '支付宝已关闭这笔订单。',
  expired: '这笔订单已过期。',
  failed: '这笔付款需要人工核对，请保留订单号。',
  refunded: '这笔订单已全额退款。',
};

export default function PaymentResult() {
  const [message, setMessage] = useState('正在查询订单状态…');
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState('');
  const check = useCallback(async (signal?: AbortSignal) => {
    const id = new URLSearchParams(window.location.search).get('order');
    if (!id || !/^[0-9a-f]{32}$/.test(id)) {
      setMessage('请从食刻的会员页面发起付款或查看最近订单。');
      return;
    }
    setOrder(id);
    setBusy(true);
    try {
      const endpoint = '/api/payments/orders?' + new URLSearchParams({ order: id });
      const response = await fetch(endpoint, { cache: 'no-store', signal });
      if (response.status === 401) setMessage('请先返回食刻并登录购买时使用的账号，再查询订单。');
      else if (response.status === 404) setMessage('当前账户下未找到此订单。');
      else if (!response.ok) setMessage('暂时无法核对订单，请稍后重新查询。');
      else {
        const { order: current } = await response.json() as { order?: { status: string } };
        setMessage(statusMessages[current?.status ?? ""] ?? '订单正在核对中。');
      }
    } catch {
      if (!signal?.aborted) setMessage('暂时无法核对订单，请稍后重新查询。');
    } finally {
      if (!signal?.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void check(controller.signal);
    return () => controller.abort();
  }, [check]);

  return <main className={s.paymentResult}>
    <section className={s.card}>
      <h1>支付宝付款结果</h1>
      <p role="status">{message}</p>
      {order && <p className={s.orderReference}>订单号 {order}</p>}
      <div className={s.paymentActions}>
        {order && <button type="button" className="secondary" disabled={busy} onClick={() => void check()}>重新查询</button>}
        <a href="/">返回食刻</a>
      </div>
    </section>
  </main>;
}

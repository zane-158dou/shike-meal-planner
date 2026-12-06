import { useRouter } from 'next/navigation';
import { useState } from 'react';
import s from './membership-panel.module.css';

export function MembershipCheckout({ accountId, canPurchase, priceMinor, isCurrent }:
  { accountId: string; canPurchase: boolean; priceMinor: number; isCurrent: () => boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function interact(pay: boolean) {
    if (busy || !isCurrent()) return;
    setBusy(true);
    setMessage('');
    const headers = { 'X-Shike-Expected-Account': accountId };
    try {
      const response = await fetch('/api/payments/orders', pay ? {
        method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) ||
          (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ? 'mobile' : 'desktop' }),
      } : { headers, cache: 'no-store' });
      const result = await response.json() as { error?: string; checkoutUrl?: string; order?: { id: string } };
      if (!isCurrent()) return;
      if (!response.ok) {
        setMessage(result.error ?? '暂时无法连接支付宝，请稍后重试。');
        return;
      }
      if (pay && result.checkoutUrl) window.location.assign(result.checkoutUrl);
      else if (pay) setMessage('暂未收到支付宝收银台链接，请重试。');
      else if (result.order) router.push('/payments/result?' + new URLSearchParams({ order: result.order.id }));
      else setMessage('当前账号暂无付款订单。');
    } catch {
      if (isCurrent()) setMessage('暂时无法连接支付宝，请稍后重试。');
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  return <div>
    <h3>Plus 会员购买</h3>
    <p>¥{(priceMinor / 100).toFixed(2)} / 30 天 · 一次性付款，到期后可手动续购。</p>
    <div className={s.paymentActions}>
      {canPurchase && <button type="button" className="primary" disabled={busy} onClick={() => void interact(true)}>支付宝购买</button>}
      <button type="button" className="secondary" disabled={busy} onClick={() => void interact(false)}>查看最近订单</button>
    </div>
    {message && <p role="status">{message}</p>}
  </div>;
}

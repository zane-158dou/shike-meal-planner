import type { PaymentAdapter, ProviderLookup } from './payments.ts';
import { ApiError, boundedText } from './server-helpers.ts';

const gateways = {
  sandbox: 'https://openapi-sandbox.dl.alipaydev.com/gateway.do',
  production: 'https://openapi.alipay.com/gateway.do',
} as const;
const rsa = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
const utf8 = new TextEncoder();
type Params = Record<string, string>;
type OrderInput = Parameters<PaymentAdapter['createCheckout']>[0];
type GatewayResult = Record<string, unknown>;
type Settings = {
  mode: keyof typeof gateways;
  appId: string;
  merchantId: string;
  privateKey: string;
  publicKey: string;
  origin: string;
};

const canonical = (fields: Params) => Object.keys(fields).sort()
  .filter(key => fields[key] !== '').map(key => key + '=' + fields[key]).join('&');
const bytes = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0));
const pem = (value: string, label: string) => bytes(value.replaceAll('-----BEGIN ' + label + '-----', '')
  .replaceAll('-----END ' + label + '-----', '').replace(/\s/g, ''));
const chinaTime = (ms: number) => new Date(ms + 8 * 3_600_000).toISOString().slice(0, 19).replace('T', ' ');
const tradeId = (value: unknown): value is string => typeof value === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(value);

function cents(value: unknown) {
  const match = typeof value === 'string' && /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error('Invalid Alipay amount');
  return Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

export class AlipayWeb {
  readonly appId: string;
  readonly merchantId: string;
  readonly provider: string;
  private readonly gateway: string;
  private privateKey?: Promise<CryptoKey>;
  private publicKey?: Promise<CryptoKey>;
  private readonly config: Settings;

  constructor(config: Settings) {
    this.config = config;
    this.appId = config.appId;
    this.merchantId = config.merchantId;
    this.provider = 'alipay-vibe-' + config.mode;
    this.gateway = gateways[config.mode];
  }

  async validateKeys() {
    await Promise.all([this.signingKey(), this.verificationKey()]);
  }

  private signingKey() {
    return this.privateKey ??= crypto.subtle.importKey('pkcs8', pem(this.config.privateKey, 'PRIVATE KEY'), rsa, false, ['sign']);
  }

  private verificationKey() {
    return this.publicKey ??= crypto.subtle.importKey('spki', pem(this.config.publicKey, 'PUBLIC KEY'), rsa, false, ['verify']);
  }

  private async verify(content: string, signature: string) {
    if (!(await crypto.subtle.verify(rsa, await this.verificationKey(), bytes(signature), utf8.encode(content)))) {
      throw new Error('Alipay signature did not verify');
    }
  }

  private async signed(method: string, biz: Record<string, unknown>, extra: Params = {}) {
    const params: Params = {
      app_id: this.appId, method, charset: 'utf-8', format: 'JSON', sign_type: 'RSA2', version: '1.0',
      timestamp: chinaTime(Date.now()), biz_content: JSON.stringify(biz), ...extra,
    };
    const signature = new Uint8Array(await crypto.subtle.sign(rsa, await this.signingKey(), utf8.encode(canonical(params))));
    params.sign = btoa(String.fromCharCode(...signature));
    return new URLSearchParams(params);
  }

  async createCheckout(order: OrderInput, device: 'desktop' | 'mobile' = 'desktop') {
    if (order.currency !== 'CNY' || !tradeId(order.id)) throw new Error('Invalid Alipay order');
    const returnUrl = new URL('/payments/result', this.config.origin);
    returnUrl.searchParams.set('order', order.id);
    const extra: Params = { return_url: returnUrl.href };
    if (this.config.origin.startsWith('https://')) {
      extra.notify_url = new URL('/api/payments/webhook', this.config.origin).href;
    }
    const wap = this.config.mode === 'production' && device === 'mobile';
    const params = await this.signed(wap ? 'alipay.trade.wap.pay' : 'alipay.trade.page.pay', {
      out_trade_no: order.id, total_amount: (order.amountMinor / 100).toFixed(2),
      subject: 'SHIKE 食刻 Plus 30天会员', product_code: wap ? 'QUICK_WAP_WAY' : 'FAST_INSTANT_TRADE_PAY',
      time_expire: chinaTime(order.expiresAt),
      ...(device === 'desktop' ? { qr_pay_mode: '2' } : {}),
    }, extra);
    return { checkoutUrl: this.gateway + '?' + params };
  }

  private async request(method: string, biz: Record<string, unknown>): Promise<GatewayResult> {

    const query = method === 'alipay.trade.query';
    const body = await this.signed(method, biz);
    let remainingRetries = query ? 1 : 0;
    let raw: string;
    while (true) {
      const response = await fetch(this.gateway, {
        method: 'POST', body, signal: AbortSignal.timeout(query ? 5_000 : 10_000), redirect: 'manual',
      }).catch(() => null);
      if (response?.ok) {
        const payload = await boundedText(response, 128_000).catch((error: unknown) => {
          if (error instanceof ApiError) throw error;
          return null;
        });
        if (payload !== null) {
          raw = payload;
          break;
        }
      } else if (response) {
        await response.body?.cancel().catch(() => {});
        if (![502, 503, 504].includes(response.status)) remainingRetries = 0;
      }
      if (remainingRetries === 0) {
        throw new ApiError('支付宝网关暂不可用，请稍后重试。', 502, 'ALIPAY_GATEWAY_UNAVAILABLE');
      }
      remainingRetries -= 1;
    }
    // RSA2 covers the original JSON bytes of the response object, including its escapes and whitespace.
    const fields = JSON.parse(raw) as Record<string, unknown>;
    const name = method.replaceAll('.', '_') + '_response';
    const match = /^\s*\{\s*"([^"]+)"\s*:\s*(\{[\s\S]*\})\s*,\s*"sign"\s*:\s*"([A-Za-z0-9+/=]+)"\s*\}\s*$/u.exec(raw);
    if (!match || (match[1] !== name && match[1] !== 'error_response') || Object.keys(fields).length !== 2) {
      throw new Error('Unexpected Alipay response envelope');
    }
    await this.verify(match[2], match[3]);
    return JSON.parse(match[2]) as GatewayResult;
  }

  async verifyNotification(raw: Uint8Array, headers: Headers) {
    if (headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/x-www-form-urlencoded') {
      throw new Error('Unexpected Alipay notification content type');
    }
    const params: Params = Object.create(null);
    for (const [name, value] of new URLSearchParams(new TextDecoder('utf-8', { fatal: true }).decode(raw))) {
      if (Object.hasOwn(params, name)) throw new Error('Duplicate Alipay field');
      params[name] = value;
    }
    const { sign, sign_type: signType, ...signed } = params;
    if (!sign || signType !== 'RSA2') throw new Error('Invalid Alipay signature format');
    await this.verify(canonical(signed), sign);
    if (signed.app_id !== this.appId || signed.seller_id !== this.merchantId || signed.notify_type !== 'trade_status_sync' ||
        !tradeId(signed.out_trade_no) || !tradeId(signed.trade_no) || !tradeId(signed.notify_id)) {
      throw new Error('Unrecognized Alipay notification');
    }
    const reference = { eventId: signed.notify_id, orderId: signed.out_trade_no, transactionId: signed.trade_no, amountMinor: cents(signed.total_amount) };
    if (signed.gmt_refund || signed.refund_fee || signed.out_biz_no) {
      if (tradeId(signed.out_biz_no) && signed.refund_fee) {
        return { ...reference, kind: 'refund', refundRequestId: signed.out_biz_no, refundMinor: cents(signed.refund_fee) } as const;
      }
      return { ...reference, kind: 'other' } as const;
    }
    const kind = ['TRADE_SUCCESS', 'TRADE_FINISHED'].includes(signed.trade_status) ? 'paid' : 'other';
    const paidAt = kind === 'paid' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(signed.gmt_payment ?? '')
      ? Date.parse(signed.gmt_payment.replace(' ', 'T') + '+08:00') : undefined;
    return { ...reference, kind, paidAt } as const;
  }

  async lookupOrder(orderId: string): Promise<ProviderLookup> {
    const r = await this.request('alipay.trade.query', { out_trade_no: orderId });
    if (r.code !== '10000') {
      if (r.sub_code === 'ACQ.TRADE_NOT_EXIST') return { status: 'missing' } as const;
      throw new Error('Alipay order query was declined');
    }
    if (r.out_trade_no !== orderId || !tradeId(r.trade_no) ||
        (r.seller_id !== undefined && r.seller_id !== this.merchantId) ||
        (r.app_id !== undefined && r.app_id !== this.appId) ||
        (r.trans_currency !== undefined && r.trans_currency !== 'CNY')) throw new Error('Alipay order identity mismatch');
    const base = { appId: this.appId, merchantId: this.merchantId, orderId, transactionId: r.trade_no,
      amountMinor: cents(r.total_amount), currency: 'CNY' };
    if (r.trade_status === 'WAIT_BUYER_PAY') return { ...base, status: 'pending', paidAt: null } as const;
    if (r.trade_status === 'TRADE_CLOSED') return { ...base, status: 'closed', paidAt: null } as const;
    if (r.trade_status !== 'TRADE_SUCCESS' && r.trade_status !== 'TRADE_FINISHED') return { status: 'unknown' };
    // The optional send_pay_date is seller credit time. A verified paid query need not include payment time.
    return { ...base, status: 'paid', paidAt: null } as const;
  }

  async close(orderId: string) {
    const r = await this.request('alipay.trade.close', { out_trade_no: orderId });
    if (r.code !== '10000' && !['ACQ.TRADE_NOT_EXIST', 'ACQ.TRADE_STATUS_ERROR', 'ACQ.TRADE_HAS_CLOSE'].includes(String(r.sub_code))) {
      throw new Error('Alipay order close was declined');
    }
  }

  async refund(orderId: string, transactionId: string, amountMinor: number) {
    const r = await this.request('alipay.trade.refund', {
      out_trade_no: orderId, trade_no: transactionId, out_request_no: orderId + '_full',
      refund_amount: (amountMinor / 100).toFixed(2),
    });
    if (r.code !== '10000') throw new Error('Alipay refund was declined');
  }

  async fullRefundConfirmed(orderId: string, transactionId: string, amountMinor: number, requestId = orderId + '_full') {
    const r = await this.request('alipay.trade.fastpay.refund.query', {
      out_trade_no: orderId, trade_no: transactionId, out_request_no: requestId,
    });
    if (r.code !== '10000') {
      if (r.sub_code === 'ACQ.REFUND_NOT_EXIST' || r.sub_code === 'ACQ.TRADE_NOT_EXIST') return false;
      throw new Error('Alipay refund query was declined');
    }
    if (!r.refund_status) return false;
    if (r.out_trade_no !== orderId || r.trade_no !== transactionId || r.out_request_no !== requestId) {
      throw new Error('Alipay refund identity mismatch');
    }
    return r.refund_status === 'REFUND_SUCCESS' && cents(r.refund_amount) === amountMinor;
  }
}

import { runtimeSecret } from './server-helpers';

// Weekly compute is local CPU, not an AI request. Never derive these from AI settings.
const defaults = {
  PLUS_POOL_ENABLED: true, DEVELOPER_POOL_ENABLED: true,
  PLUS_HOURLY_LIMIT: 12, PLUS_DAILY_LIMIT: 50, PLUS_ACCOUNT_CONCURRENT: 1, DEVELOPER_ACCOUNT_CONCURRENT: 2,
  PLUS_POOL_CONCURRENT: 6, DEVELOPER_POOL_CONCURRENT: 2, GLOBAL_CONCURRENT: 8,
  ACCOUNT_HARD_ATTEMPTS_24H: 100, PLUS_POOL_HARD_ATTEMPTS_24H: 5000,
  DEVELOPER_POOL_HARD_ATTEMPTS_24H: 500, GLOBAL_HARD_ATTEMPTS_24H: 5500, LEASE_MS: 30000,
};
export async function weeklyPolicy() {
  const p = {...defaults};
  await Promise.all((Object.keys(p) as (keyof typeof p)[]).map(async k => {
    const value = await runtimeSecret('WEEKLY_'+k);
    if (!value) return;
    if (k==='PLUS_POOL_ENABLED'||k==='DEVELOPER_POOL_ENABLED') {
      if (!['true','false'].includes(value)) throw Error('Invalid weekly configuration');
      p[k]=value==='true';
    } else {
      const n=Number(value);
      if (!/^\d+$/.test(value)||!Number.isSafeInteger(n)||n<1||n>(k==='LEASE_MS'?300000:1000000)) throw Error('Invalid weekly configuration');
      p[k]=n;
    }
  }));
  return p;
}

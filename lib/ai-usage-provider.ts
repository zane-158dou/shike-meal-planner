import { ApiError, boundedText } from './server-helpers';

type Payload = Record<string,unknown>;
function httpError(provider: 'deepseek'|'qwen', status: number, data: Payload) {
  const err = data.error && typeof data.error === 'object' ? data.error as Payload : {};
  const code = err.code ?? data.code;
  // DeepSeek documents HTTP 402 as insufficient balance. Never infer balance from free text or 429 alone.
  if ((provider === 'deepseek' && status === 402) || code === 'insufficient_balance' || code === 'Arrearage')
    return new ApiError('模型服务商余额不足。',502,'AI_PROVIDER_BALANCE_INSUFFICIENT');
  if (code === 'insufficient_quota' || (provider === 'qwen' && code === 'AllocationQuota.FreeTierOnly'))
    return new ApiError('模型服务商可用额度已用完，并非平台请求池已满。',502,'AI_PROVIDER_QUOTA_EXHAUSTED');
  if (status === 401 || status === 403) return new ApiError('模型服务拒绝认证或授权。',502,'AI_PROVIDER_AUTH_ERROR');
  if (status === 429) return new ApiError('模型服务商请求过于频繁，请稍后重试。',429,'AI_PROVIDER_RATE_LIMIT');
  if (status === 408 || status === 504) return new ApiError('AI 生成超时。',504,'AI_PROVIDER_TIMEOUT');
  return new ApiError('模型服务返回错误，请稍后重试。',502,'UPSTREAM_ERROR');
}

export async function fetchPlanProvider(provider: 'deepseek'|'qwen', endpoint:string, options:RequestInit, onFailure:(data:Payload)=>void, onDispatch?:()=>void):Promise<Payload> {
  const name = provider==='deepseek' ? 'DeepSeek' : '通义千问';
  try {
    const response = fetch(endpoint,{...options,redirect:'manual',signal:AbortSignal.timeout(60_000)});
    onDispatch?.(); // Transport invoked; not proof of provider receipt or billing.
    const res = await response;
    if (res.status >= 300 && res.status < 400) throw new ApiError('模型服务返回跳转，已停止请求。',502,'UPSTREAM_REDIRECT');
    let data: Payload = {};
    try {
      const parsed:unknown = JSON.parse(await boundedText(res,res.ok ? 2*1024*1024 : 32*1024));
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error();
      data = parsed as Payload;
    } catch (error) {
      if (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)) throw error;
      if (res.ok) throw new ApiError('模型服务返回了无效响应。',502,'UPSTREAM_INVALID_JSON');
    }
    if (!res.ok || data.error) { onFailure(data); throw httpError(provider,res.status,data); }
    return data;
  } catch (error) {
    if (error instanceof ApiError) throw new ApiError(`${name}：${error.message}`,error.status,error.code);
    if (error instanceof Error && ['AbortError','TimeoutError'].includes(error.name)) throw new ApiError(`${name}：AI 生成超时。`,504,'AI_PROVIDER_TIMEOUT');
    throw new ApiError(`${name}：模型服务暂时无法连接。`,502,'UPSTREAM_UNAVAILABLE');
  }
}

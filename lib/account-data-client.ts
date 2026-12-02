export async function accountData<T=unknown>(account:string,signal:AbortSignal,query:string,body?:Record<string,unknown>):Promise<T>{
  const response=await fetch('/api/account-data'+query,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',signal,headers:{'x-shike-expected-account':account,...(body?{'Content-Type':'application/json'}:{})},body:body&&JSON.stringify(body)});
  const result=await response.json();if(!response.ok)throw Error((result as {error?:string})?.error||'账户请求失败，请重试。');signal.throwIfAborted();return result as T;
}

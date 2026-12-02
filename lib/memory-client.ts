export async function signalReplacement(accountId:string,ingredient:string){
  if(!ingredient.trim())return;
  const headers={'X-Shike-Expected-Account':accountId,'Content-Type':'application/json'};
  const options={headers,credentials:'same-origin',mode:'same-origin',redirect:'error',cache:'no-store'} as const;
  const consent=await fetch('/api/memory?consent=1',{...options,signal:AbortSignal.timeout(5000)});
  if(!consent.ok||(await consent.json() as {enabled?:boolean}).enabled!==true)return;
  await fetch('/api/memory',{...options,method:'POST',body:JSON.stringify({action:'swap',ingredient}),signal:AbortSignal.timeout(5000)});
}

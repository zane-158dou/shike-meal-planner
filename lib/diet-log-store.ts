import { accountNutrition, type DietLog, type LogMutation } from './diet-log.ts';
import { ApiError } from './server-helpers.ts';

type Row={id:string;log_date:string;meal:DietLog['meal'];version:number;payload:string;result:string;updated_at:string};
const decode=(r:Row):DietLog=>({id:r.id,date:r.log_date,meal:r.meal,version:r.version,payload:JSON.parse(r.payload),result:JSON.parse(r.result),updatedAt:r.updated_at});
const conflict=()=>new ApiError('饮食记录已在其他页面更新，请重新读取后再保存。',409,'DIET_LOG_CONFLICT');
const unavailable=()=>new ApiError('饮食记录服务暂不可用，请稍后重试。',503,'DIET_LOG_UNAVAILABLE');
async function storage<T>(operation:()=>Promise<T>) {
  try{return await operation();}catch(e){if(e instanceof ApiError)throw e;throw unavailable();}
}
export async function listDietLogs(db:D1Database,account:string,date:string) {
  return storage(async()=>{
    const r=await db.prepare('SELECT id,log_date,meal,version,payload,result,updated_at FROM dietary_logs WHERE account_id=? AND log_date=? ORDER BY meal,rowid').bind(account,date).all<Row>();
    if(!r.success)throw unavailable();
    return r.results.map(decode);
  });
}

export async function mutateDietLog(db:D1Database,account:string,input:LogMutation) {
  const {date,meal,expectedVersion}=input;
  const create=input.action==='save'&&expectedVersion===0;
  const needsId=()=>new ApiError('需要记录标识，请刷新后重试。',400,'DIET_LOG_ID_REQUIRED');
  if(!input.id&&meal==='加餐')throw needsId();
  return storage(async()=>{
    let id=input.id?.toLowerCase();
    if(!id&&!create){
      // Legacy regular-meal mutations: pin the original identity before the CAS.
      // With any retired IDs we cannot prove that an old tab meant today's incarnation.
      const old=await db.prepare(`SELECT id FROM dietary_logs WHERE account_id=? AND log_date=? AND meal=?
        AND NOT EXISTS(SELECT 1 FROM dietary_log_tombstones WHERE account_id=?)`).bind(account,date,meal,account).first<{id:string}>();
      if(!old)throw needsId();
      id=old.id;
    }
    id??=crypto.randomUUID();
    const predicate='account_id=? AND id=? AND log_date=? AND meal=? AND version=?';
    const keys=[account,id,date,meal,expectedVersion];
    if(input.action==='delete'){
      // Atomic: retire this identity only if the exact revision is deleted.
      const rows=await db.batch([
        db.prepare(`INSERT INTO dietary_log_tombstones(account_id,id) SELECT account_id,id FROM dietary_logs WHERE ${predicate}`).bind(...keys),
        db.prepare(`DELETE FROM dietary_logs WHERE ${predicate}`).bind(...keys),
      ]);
      if(rows.length!==2||rows.some(r=>!r.success))throw unavailable();
      if(rows[1].meta.changes!==1)throw conflict();
      return {deleted:true};
    }
    const payload=JSON.stringify(input.payload),result=accountNutrition(input.payload),now=new Date().toISOString();
    // A legacy id-less main-meal create is safe only before this account has any
    // deletions. Otherwise a delayed create could resurrect a deleted meal.
    const guard=input.id?'account_id=? AND id=?':'account_id=?';
    const r=create
      ? await db.prepare(`INSERT INTO dietary_logs(account_id,id,log_date,meal,version,payload,result,updated_at)
          SELECT ?,?,?,?,1,?,?,? WHERE NOT EXISTS (SELECT 1 FROM dietary_log_tombstones WHERE ${guard})
          ON CONFLICT DO NOTHING`).bind(account,id,date,meal,payload,JSON.stringify(result),now,account,...(input.id?[id]:[])).run()
      : await db.prepare(`UPDATE dietary_logs SET version=version+1,payload=?,result=?,updated_at=? WHERE ${predicate}`).bind(payload,JSON.stringify(result),now,...keys).run();
    if(!r.success)throw unavailable();
    if(r.meta.changes!==1)throw conflict();
    return {record:{id,date,meal,version:expectedVersion+1,payload:input.payload,result,updatedAt:now} satisfies DietLog};
  });
}

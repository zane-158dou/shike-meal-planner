import { accountNutrition, type DietLog, type LogMutation } from './diet-log.ts';
import { ApiError } from './server-helpers.ts';

type Row={log_date:string;meal:string;version:number;payload:string;result:string;updated_at:string};
const decode=(r:Row):DietLog=>({date:r.log_date,meal:r.meal,version:r.version,payload:JSON.parse(r.payload),result:JSON.parse(r.result),updatedAt:r.updated_at});
export async function listDietLogs(db:D1Database,account:string,date:string) {
  const {results}=await db.prepare('SELECT log_date,meal,version,payload,result,updated_at FROM dietary_logs WHERE account_id=? AND log_date=? ORDER BY meal').bind(account,date).all<Row>();
  return results.map(decode);
}
export async function mutateDietLog(db:D1Database,account:string,input:LogMutation) {
  const {date,meal,expectedVersion}=input;
  const keys=[account,date,meal];
  const conflict=()=>new ApiError('饮食记录已在其他页面更新，请重新读取后再保存。',409,'DIET_LOG_CONFLICT');
  if(input.action==='delete'){
    const r=await db.prepare('DELETE FROM dietary_logs WHERE account_id=? AND log_date=? AND meal=? AND version=?').bind(...keys,expectedVersion).run();
    if(r.meta.changes!==1)throw conflict();
    return {deleted:true};
  }
  const payload=JSON.stringify(input.payload),result=JSON.stringify(accountNutrition(input.payload)),now=new Date().toISOString();
  const r=expectedVersion===0
    ? await db.prepare('INSERT INTO dietary_logs(account_id,log_date,meal,version,payload,result,updated_at) VALUES(?,?,?,1,?,?,?) ON CONFLICT(account_id,log_date,meal) DO NOTHING').bind(...keys,payload,result,now).run()
    : await db.prepare('UPDATE dietary_logs SET version=version+1,payload=?,result=?,updated_at=? WHERE account_id=? AND log_date=? AND meal=? AND version=?').bind(payload,result,now,...keys,expectedVersion).run();
  if(!r.success||r.meta.changes!==1)throw conflict();
  return {record:{date,meal,version:expectedVersion+1,payload:input.payload,result:JSON.parse(result),updatedAt:now} satisfies DietLog};
}

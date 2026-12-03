import type { Preferences, MealSlot, ShoppingItem, Recipe } from '@/lib/meal-engine';
import type { FitnessPlan } from '@/lib/fitness';
import type { Reports } from './fitness-results';

export type Source = {method:'local'|'ai'|'fitness'|'manual'; model?:string;usageId?:string;nutritionSnapshotId?:string};
export type StoredWeeklyReport=Awaited<ReturnType<typeof import('../lib/weekly-optimizer').optimizeWeek>>['weeklyReport'];
export type Snapshot = Source & {weeklyReport?:StoredWeeklyReport;preferences:Preferences;slots:MealSlot[];startDate:string;checked:string[];extras:ShoppingItem[];mode:'ordinary'|'fitness';fitnessPlan?:FitnessPlan;reports?:Reports;explanation?:string};
export type Summary = Source & {id:string;title:string;mode:Snapshot['mode'];version:number;starred:boolean;createdAt:string;updatedAt:string;days?:number;dishTitles?:string[];nutritionKcal?:number|null};
export type Saved = {id:string;version:number;title:string;snapshot:Snapshot};
export type Favorite = {id:string;title:string} & ({kind:'recipe';payload:{recipe:Recipe}}|{kind:'combo';payload:{slots:MealSlot[]}});
export class HistoryError extends Error {constructor(readonly status:number,message:string){super(message)}}
export async function historyRequest<T>(account:string, query='',body?:unknown):Promise<T>{
  const response=await fetch('/api/history'+query,{method:body?'POST':'GET',mode:'same-origin',credentials:'same-origin',redirect:'error',cache:'no-store',headers:{'X-Shike-Expected-Account':account,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(20000)});
  const data=await response.json().catch(()=>null);
  if(!response.ok||!data)throw new HistoryError(response.status,data&&typeof data==='object'&&'error'in data&&typeof data.error==='string'?data.error:'历史记录服务暂不可用。');
  return data as T;
}
export type Track = {id:string;version:number;title:string;last?:string;forked?:boolean};
export const newTrack=(title:string,id:string=crypto.randomUUID()):Track=>({id,version:0,title:title.slice(0,120)});
export type SyncState = 'idle'|'syncing'|'synced'|'pending'|'conflict'|'invalid';
// One ordered queue per mounted account. Keep the failed head and every later edit in RAM.
export class Journal {
  private queue:{track:Track;snapshot:Snapshot}[]=[];
  private busy=false;
  status:SyncState='idle';
  constructor(private account:string,private current:()=>boolean,private notify:(s:SyncState)=>void){}
  private state(s:SyncState){this.status=s;if(this.current())this.notify(s)}
  append(track:Track,snapshot:Snapshot){
    const key=JSON.stringify(snapshot);if(track.last===key)return;
    track.last=key;this.queue.push({track,snapshot});
    if(this.status!=='conflict'&&this.status!=='pending')void this.run();
  }
  fork(){const t=this.queue[0]?.track;if(!t||this.status!=='conflict')return;Object.assign(t,newTrack(t.title+'（副本）'),{forked:true});void this.run()}
  async run(){
    if(this.busy||!this.current())return;
    this.busy=true;
    try {
      while(this.current()&&this.queue.length){
        this.state('syncing');
        const {track,snapshot}=this.queue[0];
        try {
          const saved=await historyRequest<{id:string;version:number}>(this.account,'',{action:'save',id:track.id,title:track.title,expectedVersion:track.version,snapshot:track.forked?{...snapshot,usageId:undefined}:snapshot});
          if(!this.current())return;
          track.version=saved.version;
          this.queue.shift();
        }catch(e){
          if(!this.current())return;
          if(e instanceof HistoryError&&[400,413,422].includes(e.status)){
            // An invalid edit is not a version; allow the corrected state to proceed.
            this.queue.shift();this.state('invalid');if(!this.queue.length)return;continue;
          }
          this.state(e instanceof HistoryError&&e.status===409?'conflict':'pending');return;
        }
      }
      this.state('synced');
    }finally{this.busy=false}
  }
}

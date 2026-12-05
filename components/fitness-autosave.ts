'use client';
import {useEffect,useRef,useState} from 'react';
import {normalizeFitnessDefaults} from '@/lib/fitness-defaults';
import type {FitnessDefaults} from '@/lib/profile-types';

const guestKey='shike.fit.guest.v1';
export function readGuest():FitnessDefaults|null {
  try {return normalizeFitnessDefaults(JSON.parse(localStorage.getItem(guestKey)??'null'));}catch{return null;}
}
export type FitnessSync={initial?:FitnessDefaults; version:string; current:()=>boolean; write:(value:FitnessDefaults|null,version:string,signal:AbortSignal)=>Promise<void>};
export function useFitnessAutosave(owner:string|null|undefined,sync:FitnessSync,candidate:string|null,enabled:boolean,initiallyEnabled:boolean,migration:FitnessDefaults|null,onDeleted:()=>void){
  const [status,setStatus]=useState<'idle'|'saving'|'saved'|'failed'|'conflict'>(initiallyEnabled?'saved':'idle');
  const [deleting,setDeleting]=useState(false),[attempt,setAttempt]=useState(0);
  const [last,setLast]=useState<string|null>(initiallyEnabled?candidate:null),flight=useRef<AbortController|null>(null);
  const latest=useRef({sync,migration,onDeleted});useEffect(()=>{latest.current={sync,migration,onDeleted};},[sync,migration,onDeleted]);
  useEffect(()=>()=>{flight.current?.abort();},[]);
  useEffect(()=>{
    if(owner===undefined || flight.current || status==='failed'||status==='conflict'||(!deleting&&(!enabled||!candidate||last===candidate)))return;
    const version=latest.current.sync.version;
    const timer=setTimeout(async()=>{
      const {sync,migration,onDeleted}=latest.current;
      if(!sync.current() || flight.current)return;
      const ctrl=new AbortController();flight.current=ctrl;setStatus('saving');
      try {
        if(owner===null){if(deleting)localStorage.removeItem(guestKey);else localStorage.setItem(guestKey,candidate!);}
        else await sync.write(deleting?null:JSON.parse(candidate!),version,ctrl.signal);
        if(ctrl.signal.aborted)return;
        setLast(deleting?null:candidate);
        if(owner && migration && JSON.stringify(readGuest())===JSON.stringify(migration))localStorage.removeItem(guestKey);
        setStatus('saved');if(deleting){setDeleting(false);onDeleted();}
      }catch(e){if(!ctrl.signal.aborted)setStatus(e instanceof Error&&e.message==='PROFILE_VERSION_CONFLICT'?'conflict':'failed');}
      finally{flight.current=null;if(!ctrl.signal.aborted)setAttempt(n=>n+1);}
    },deleting?0:650);
    return ()=>clearTimeout(timer);
  },[owner,candidate,enabled,deleting,status,attempt,last]);
  const pending=(status==='idle'||status==='saved')&&enabled&&!!candidate&&candidate!==last;
  return {status:pending?'pending' as const:status,deleting,remove:()=>{setStatus('idle');setDeleting(true);},retry:()=>{setStatus('idle');setAttempt(n=>n+1);}};
}

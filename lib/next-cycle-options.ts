import type { Candidate } from './next-cycle.ts';
import type { WeeklyOptions } from './weekly-options.ts';

// Only these two soft weekly inputs are editable. No menu, account memory or Fit mutation.
export function selectedOptions(base:WeeklyOptions,items:Candidate[],ids:string[],avoid:string[]){
  const likes=[...base.likes],blocked=[...base.dislikes,...avoid].filter(Boolean);
  let efficiency=base.weights.efficiency;
  for(const {id,change} of items){
    if(!ids.includes(id))continue;
    if(change.kind==='efficiency')efficiency=Math.max(efficiency,change.value);
    else if(likes.length<24&&!likes.includes(change.name)&&!blocked.some(b=>change.name.includes(b)||b.includes(change.name)))likes.push(change.name);
  }
  return {...base,likes,weights:{...base.weights,efficiency},preset:efficiency===base.weights.efficiency?base.preset:'自定义'};
}

import {malaysiaBrands} from './malaysia-brands.ts';
import {malaysiaIngredientChannels,malaysiaIntents} from './malaysia-search.ts';
import {normalizeProcurementText} from './procurement-normalization.ts';

export function exactDirectoryChoice(input:string) {
  const key=normalizeProcurementText(input);if(!key)return null;
  const matches=(s:string)=>normalizeProcurementText(s)===key;
  const intent=malaysiaIntents.find(i=>[...Object.values(i.labels),...i.aliases].some(matches));
  if(intent)return {kind:'intent',id:intent.id} as const;
  const brand=malaysiaBrands.find(b=>b.enabled&&[b.displayName,...b.aliases,...b.searchOnly].some(matches));
  return brand?{kind:'brand',id:brand.id} as const:null;
}

export type DirectoryFilters={state:string;district:string;category:string;brand:string;q:string};
export function directoryPath(filters:DirectoryFilters,cursor='') {
  const params=new URLSearchParams({country:'MY',limit:'20'});
  for(const key of ['state','district','category','brand','q'] as const){const v=filters[key].trim();if(v)params.set(key,v);}
  if(cursor)params.set('cursor',cursor);
  return `/api/procurement/premises?${params}`;
}
export function malaysiaMap(parts:(string|null|undefined)[],mode?:'walking'|'driving') {
  const url=new URL(mode?'https://www.google.com/maps/dir/':'https://www.google.com/maps/search/');
  url.searchParams.set('api','1');url.searchParams.set(mode?'destination':'query',[...parts.map(p=>p?.trim()).filter(Boolean),'Malaysia'].join(', '));
  if(mode)url.searchParams.set('travelmode',mode);return url.href;
}
const popular=['lotuss','econsave','99-speedmart','mydin','aeon','nsk-trade-city','giant','jaya-grocer','village-grocer'].map(id=>id+'-my');
export function directoryBrands(state:string) {
  const rank=(id:string)=>popular.includes(id)?popular.indexOf(id):popular.length;
  return malaysiaBrands.filter(b=>b.enabled).sort((a,b)=>Number(b.regionCoverage.includes(state))-Number(a.regionCoverage.includes(state))||rank(a.id)-rank(b.id)||b.priority-a.priority||a.displayName.localeCompare(b.displayName,'en'));
}
export function listIntent(items:{name:string;category:string}[]) {
  const counts=new Map<string,number>();for(const item of items){const [id]=malaysiaIngredientChannels(item.name,item.category);counts.set(id,(counts.get(id)??0)+1);}
  return [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0]??'';
}

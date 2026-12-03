import {brandCandidates,candidateBrandId} from './malaysia-candidates.ts';
import {brandEvidence,officialDistricts} from './malaysia-evidence.ts';
import {normalizeProcurementText} from './procurement-normalization.ts';

export const premiseSource='https://data.gov.my/data-catalogue/lookup_premise';
export const malaysiaStates=Object.keys(officialDistricts);
export function officialMalaysiaState(state:string):string|null {
  const key=normalizeProcurementText(state);
  if(key==='penang') return 'Pulau Pinang';
  return malaysiaStates.find(s=>[s,s.replace(/^W\.P\. /,'')].some(a=>normalizeProcurementText(a)===key))??null;
}
export function malaysiaDistricts(state:string):readonly string[] { return officialDistricts[officialMalaysiaState(state)??'']??[]; }
export const malaysiaBrands=brandCandidates.map(b=>{
  const evidence=brandEvidence[b.id]??{}, regionCoverage=Object.keys(evidence);
  return {...b, countryCode:'MY' as const, enabled:regionCoverage.length>0, regionCoverage,
    sourceReferences:regionCoverage.length?[premiseSource]:[], evidence,
    searchTerms:[b.displayName,...b.aliases,...b.searchOnly,b.category]};
});
const enabledIds=new Set(malaysiaBrands.filter(b=>b.enabled).map(b=>b.id));
export function matchMalaysiaBrand(name:string):string|null {
  const id=candidateBrandId(name); return id && enabledIds.has(id)?id:null;
}
export function brandsForState(state?:string) {
  const raw=state?officialMalaysiaState(state):null;
  return malaysiaBrands.filter(b=>b.enabled&&(!state||!!raw&&b.regionCoverage.includes(raw)));
}

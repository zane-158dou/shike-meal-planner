// Reads parsed CSV rows as a JSON array on stdin; writes a TS snapshot to stdout.
import {candidateBrandId} from '../lib/malaysia-candidates.ts';
let json=''; process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) json+=chunk;
const evidence:Record<string,Record<string,number>>={}, districts:Record<string,Set<string>>={};
for(const r of JSON.parse(json)) {
  const state=r.state?.trim(), district=r.district?.trim();
  if(!state||!district) continue;
  (districts[state]??=new Set()).add(district);
  if(!/^(Pasar Raya \/ Supermarket|Hypermarket|Pasar Mini|Kedai Runcit|Borong|Kedai Serbaneka)$/i.test(r.premise_type.trim())) continue;
  const id=candidateBrandId(r.premise);
  if(id) (evidence[id]??={})[state]??=Number(r.premise_code);
}
if(Object.keys(districts).length!==16) throw new Error('Expected 16 states and federal territories; review input.');
function emit(name:string,type:string,entries:[string,unknown][]) {
  console.log(`export const ${name}:Record<string,${type}> = {`);
  for (const [k,v] of entries.sort(([a],[b])=>a.localeCompare(b,'en'))) console.log(`  ${JSON.stringify(k)}: ${JSON.stringify(v)},`);
  console.log('};');
}
console.log('// Generated from PriceCatcher (CC BY 4.0); see docs/malaysia-procurement-phase2.md.');
emit('brandEvidence','Record<string,number>',Object.entries(evidence));
emit('officialDistricts','string[]',Object.entries(districts).map(([k,v])=>[k,[...v].sort()]));

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkCoverage, loadInput, prepareDataset } from '../scripts/procurement-dataset.mjs';
import { activeReport, openLocal, stageAndActivate } from '../scripts/procurement-my.mjs';

const header='premise_code,premise,address,premise_type,state,district';
const csv=(...rows:string[])=>Buffer.from('\uFEFF'+[header,...rows].join('\r\n'));
const market='1,"JJ \"\"Fresh\"\"",\"17, jalan\nbaru\",Pasar Basah ,Perak,Kinta';
test('CSV preserves official fields; counts invalid, duplicate and excluded rows separately',()=>{
  const {rows,report}=prepareDataset(csv(market,market,'-1,Unknown Premise,,,,','3,Café,,Restoran Cina,,','4,Old business,,Novel type,Perak,'));
  assert.deepEqual([report.totalRows,report.validRows,report.invalidRows,report.duplicateRows],[5,3,1,1]);
  assert.equal(rows[0].name,'JJ "Fresh"'); assert.equal(rows[0].address,'17, jalan baru');
  assert.equal(JSON.parse(rows[0].raw_fields).address,'17, jalan\nbaru');
  assert.deepEqual(rows.map(r=>[r.normalized_category,r.eligible]),[['wet_market',1],['restaurant',0],['other',0]]);
  assert.deepEqual(JSON.parse(rows[1].quality_flags),['missing_address','missing_state','missing_district']);
  assert.equal(report.missingDistrictRows,2); assert.equal(report.missingAddressRows,2);
  assert.deepEqual(report.stateCoverage,['Perak']);
  assert.throws(()=>checkCoverage(report,null),/coverage/);
});
test('rejects truncation, bad UTF-8, changed schema, conflicting codes and ill-formed quotes',()=>{
  for(const invalid of [csv(),Buffer.from([255]),Buffer.from(header.replace('state','region')),csv('1,"unterminated'),csv(market,'1,Other,,Hypermarket,Perak,Kinta')]) {
    assert.throws(()=>prepareDataset(invalid));
  }
});
test('upstream errors cannot be interpreted as datasets',async t=>{
  const get=t.mock.method(globalThis,'fetch',async()=>new Response('',{status:503}));
  await assert.rejects(loadInput(null),/503/);
  assert.equal(get.mock.calls[0].arguments[0],'https://storage.data.gov.my/pricecatcher/lookup_premise.csv');
});

test('local D1: interrupted activation preserves last success; retry resumes and reimport is idempotent', async()=>{
  const dir=await mkdtemp(join(process.env.PI_SCRATCH_DIR || tmpdir(),'premise-d1-'));
  const proxy=await openLocal(dir);
  try {
    const db=proxy.env.DB as D1Database;
    const ddl=await readFile(new URL('../drizzle/0011_procurement_premises.sql',import.meta.url),'utf8');
    await db.batch(ddl.split('--> statement-breakpoint').map(sql=>db.prepare(sql.trim())));
    const fixture=(name:string)=>prepareDataset(csv(...Array.from({length:1000},(_,i)=>`${i+1},${name},Road,Pasar Mini,State ${i%16},District`)));
    const a=fixture('Initial'), b=fixture('Next');
    await stageAndActivate(db,a);
    await db.prepare("CREATE TRIGGER fail_report BEFORE UPDATE OF report ON procurement_datasets BEGIN SELECT RAISE(ABORT,'injected activation failure'); END").run();
    await assert.rejects(stageAndActivate(db,b),/injected activation failure/);
    assert.equal((await activeReport(db)).datasetVersion,a.report.datasetVersion);
    assert.deepEqual(await db.prepare(`SELECT DISTINCT name FROM procurement_premises JOIN procurement_active USING(dataset_version,source)`).raw(),[['Initial']]);
    await db.prepare('DROP TRIGGER fail_report').run();
    await stageAndActivate(db,b);
    assert.equal((await activeReport(db)).datasetVersion,b.report.datasetVersion);
    assert.equal((await stageAndActivate(db,b)).unchanged,true);
    assert.equal(await db.prepare('SELECT count(*) n FROM procurement_premises').first('n'),2000);
  } finally { await proxy.dispose(); await rm(dir,{recursive:true,force:true}); }
});

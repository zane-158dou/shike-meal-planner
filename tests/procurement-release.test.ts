import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { releaseSql } from '../scripts/procurement-release.mjs';
import { prepareDataset } from '../scripts/procurement-dataset.mjs';

test('offline publisher preserves active data on drift, validates resumed rows and safely replays quoted names',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('../drizzle/0012_procurement_premises.sql',import.meta.url),'utf8'));
    const sample=(tag:string)=>prepareDataset(Buffer.from('premise_code,premise,address,premise_type,state,district\n'+Array.from({length:1000},(_,i)=>`${i+1},${tag} O'Brien,"Road 1, town",Pasar Basah,State ${i%12},Area`).join('\n')));
    const a=sample('A'), b=sample('B');
    const active=()=>db.prepare('SELECT dataset_version FROM procurement_active').get()?.dataset_version;
    const first=releaseSql(a,'none'); db.exec(first);db.exec(first);
    assert.equal(active(),a.report.datasetVersion); assert.equal(db.prepare('SELECT count(*) AS n FROM procurement_premises').get()?.n,1000);
    assert.throws(()=>db.exec(releaseSql(b,'none'))); assert.equal(active(),a.report.datasetVersion);
    const next=releaseSql(b,a.report.datasetVersion), cut=next.indexOf('\nINSERT INTO procurement_premises');
    db.exec(next.slice(0,cut)); db.exec(next.slice(cut+1,next.indexOf('\n',cut+1)));
    db.prepare('UPDATE procurement_premises SET name=? WHERE dataset_version=? AND source_premise_code=1').run('unexpected',b.report.datasetVersion);
    assert.throws(()=>db.exec(next)); assert.equal(active(),a.report.datasetVersion);
    db.prepare('DELETE FROM procurement_premises WHERE dataset_version=? AND source_premise_code=1').run(b.report.datasetVersion);
    db.exec(next);assert.equal(active(),b.report.datasetVersion);
  } finally {db.close();}
});

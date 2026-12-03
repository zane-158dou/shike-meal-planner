// Offline publisher. Generates SQL only; never connects to a database or invokes Wrangler.
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadInput, prepareDataset, checkCoverage } from './procurement-dataset.mjs';

const literal = value => value === null ? 'NULL' : typeof value === 'number' ? String(value) : "'" + value.replaceAll("'", "''") + "'";
const active = "(SELECT dataset_version FROM procurement_active WHERE source='pricecatcher')";
// A failed assertion deliberately violates an existing NOT NULL constraint, halting the SQL import.
const assert = predicate => `INSERT INTO procurement_datasets(version,imported_at,report) SELECT NULL,'','' WHERE NOT COALESCE((${predicate}),0);`;
export function releaseSql({rows, report}, expected) {
  if (expected !== 'none' && !/^[0-9a-f]{64}$/.test(expected)) throw new Error('Pass --expected none (first release) or the reviewed active version');
  checkCoverage(report);
  const v = literal(report.datasetVersion), columns = Object.keys(rows[0]);
  const expectedActive = `${active} IS ${expected === 'none' ? 'NULL' : literal(expected)}`;
  const ok = `${expectedActive} OR ${active} = ${v}`;
  const lines = ['-- Offline PriceCatcher release. Requires migration 0012; run one publisher at a time.',assert(ok),
    assert(`${rows.length} >= 0.8 * COALESCE((SELECT json_extract(report,'$.validRows') FROM procurement_datasets WHERE version=${active}),0)`),
    `INSERT INTO procurement_datasets(version,imported_at,report) VALUES(${v},strftime('%Y-%m-%dT%H:%M:%fZ','now'),${literal(JSON.stringify({...report,status:'staging'}))}) ON CONFLICT(version) DO NOTHING;`];
  for (let i=0;i<rows.length;i+=8) {
    const chunk=rows.slice(i,i+8), tuples=chunk.map(r=>[v,...columns.map(c=>literal(r[c]))].join(','));
    lines.push(`INSERT INTO procurement_premises(dataset_version,${columns.join(',')}) VALUES ${tuples.map(t=>'('+t+')').join(',')} ON CONFLICT(dataset_version,source,country_code,source_premise_code) DO NOTHING;`);
    // EXCEPT checks every staged field, including NULL and original CSV text, even on a resumed import.
    lines.push(assert(`NOT EXISTS(SELECT * FROM (VALUES ${tuples.map(t=>'('+t+')').join(',')}) EXCEPT SELECT dataset_version,${columns.join(',')} FROM procurement_premises WHERE dataset_version=${v} AND source='pricecatcher' AND country_code='MY' AND source_premise_code IN (${chunk.map(r=>r.source_premise_code).join(',')}))`));
  }
  lines.push(assert(`(SELECT COUNT(*) FROM procurement_premises WHERE dataset_version=${v})=${rows.length}`),assert(ok),
    `UPDATE procurement_datasets SET imported_at=strftime('%Y-%m-%dT%H:%M:%fZ','now'),report=json_set(${literal(JSON.stringify(report))},'$.importedAt',strftime('%Y-%m-%dT%H:%M:%fZ','now'),'$.status','success') WHERE version=${v} AND ${active} IS NOT ${v};`,
    `INSERT INTO procurement_active(source,dataset_version) SELECT 'pricecatcher',${v} WHERE ${ok} ON CONFLICT(source) DO UPDATE SET dataset_version=excluded.dataset_version;`,assert(`${active}=${v}`));
  return lines.join('\n')+'\n';
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href===import.meta.url) {
  const {values}=parseArgs({options:{file:{type:'string'},output:{type:'string'},expected:{type:'string'}}});
  if (!values.file || !values.output) throw new Error('Supply --file <verified CSV> --output <new path> --expected <none|old version>');
  const {bytes,provenance}=await loadInput(values.file), data=prepareDataset(bytes,provenance);
  await writeFile(values.output, releaseSql(data,values.expected), {encoding:'utf8',flag:'wx'});
  console.log(JSON.stringify({sha256:data.report.sha256,version:data.report.datasetVersion,valid:data.rows.length}));
}

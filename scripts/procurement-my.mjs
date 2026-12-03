import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { getPlatformProxy } from 'wrangler';
import { checkCoverage, loadInput, prepareDataset } from './procurement-dataset.mjs';

export function openLocal(stateDir) {
  return getPlatformProxy({ configPath: fileURLToPath(new URL('./procurement-local.json', import.meta.url)),
    remoteBindings: false, envFiles: [], persist: { path: resolve(stateDir, 'v3') } });
}
export async function activeReport(db) {
  const row = await db.prepare(`SELECT d.report FROM procurement_active a JOIN procurement_datasets d
    ON d.version=a.dataset_version WHERE a.source='pricecatcher'`).first();
  return row ? JSON.parse(row.report) : null;
}

export async function stageAndActivate(db, { rows, report }) {
  const previous = await activeReport(db);
  checkCoverage(report, previous);
  const v = report.datasetVersion;
  const columns = Object.keys(rows[0]); // internal transform schema, never CSV header names
  const columnList = columns.join(',');
  if (previous?.datasetVersion !== v) {
    await db.prepare(`INSERT INTO procurement_datasets(version,imported_at,report) VALUES(?,?,?)
      ON CONFLICT(version) DO NOTHING`).bind(v, new Date().toISOString(), JSON.stringify({...report,status:'staging'})).run();
    // 16 bound variables per row; 6 rows/statement stays below D1's 100-variable limit.
    for (let start = 0; start < rows.length; start += 120) {
      const batch = [];
      for (let i = start; i < Math.min(rows.length, start+120); i += 6) {
        const part = rows.slice(i, i+6), tuple = '('+Array(columns.length+1).fill('?').join(',')+')';
        batch.push(db.prepare(`INSERT INTO procurement_premises(dataset_version,${columnList}) VALUES ${part.map(()=>tuple).join(',')}
          ON CONFLICT(dataset_version,source,country_code,source_premise_code) DO NOTHING`)
          .bind(...part.flatMap(row => [v,...columns.map(c=>row[c])])));
      }
      await db.batch(batch);
    }
  }
  // Verify all persisted fields, not just a matching count. Bound each read in size.
  const count = await db.prepare('SELECT count(*) AS n FROM procurement_premises WHERE dataset_version=?').bind(v).first('n');
  if (count !== rows.length) throw new Error('Staged row count mismatch');
  let lastCode = -1;
  for (let start=0; start<rows.length; start+=100) {
    const actual = await db.prepare(`SELECT ${columnList} FROM procurement_premises WHERE dataset_version=? AND source='pricecatcher'
      AND country_code='MY' AND source_premise_code>? ORDER BY source_premise_code LIMIT 100`).bind(v,lastCode).raw();
    const expected = rows.slice(start,start+100).map(row=>columns.map(c=>row[c]));
    if (JSON.stringify(actual)!==JSON.stringify(expected)) throw new Error('Staged content mismatch');
    lastCode = rows[start+actual.length-1].source_premise_code;
  }
  if (previous?.datasetVersion === v) return {...previous, unchanged:true};
  const importedAt = new Date().toISOString(), result = {...report,importedAt,status:'success'};
  // A single D1 transaction. Staging data is never visible through the active pointer.
  const switchPointer = previous ? db.prepare(`UPDATE procurement_active SET dataset_version=? WHERE source='pricecatcher' AND dataset_version=?`)
    .bind(v,previous.datasetVersion) : db.prepare(`INSERT INTO procurement_active(source,dataset_version) VALUES('pricecatcher',?)`).bind(v);
  const [switched] = await db.batch([switchPointer, db.prepare(`UPDATE procurement_datasets SET report=?,imported_at=? WHERE version=?
    AND EXISTS (SELECT 1 FROM procurement_active WHERE source='pricecatcher' AND dataset_version=?)`).bind(JSON.stringify(result),importedAt,v,v)]);
  if (!switched.meta.changes) throw new Error('Active version changed during import; retry after inspection');
  return result;
}

async function main() {
  const [mode,...args] = process.argv.slice(2);
  if (!['import','stats','validate'].includes(mode)) throw new Error('Expected import, validate or stats');
  const {values} = parseArgs({args,options:{file:{type:'string'},'state-dir':{type:'string'}}});
  if (mode==='stats' && values.file) throw new Error('stats does not accept a file');
  let data;
  if (mode!=='stats') {
    const {bytes,provenance}=await loadInput(values.file);
    data=prepareDataset(bytes,provenance);
    checkCoverage(data.report);
    if (mode==='validate') return {...data.report,status:'validated'};
  }
  const proxy=await openLocal(values['state-dir'] ?? join('.wrangler','state'));
  try {
    if (mode==='stats') return await activeReport(proxy.env.DB) ?? {source:'pricecatcher',status:'no-active-version'};
    return await stageAndActivate(proxy.env.DB,data);
  } finally { await proxy.dispose(); }
}
if (process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  main().then(report=>console.log(JSON.stringify(report,null,2))).catch(error=>{
    console.error(JSON.stringify({source:'pricecatcher',status:'failed',error:error.message})); process.exitCode=1;
  });
}

import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {workflow} from '../scripts/admin-d1-maintenance.mjs';

test('disposable local D1: import exact reviewed files, detect drift/replay, and roll back audit on mutation failure',t=>{
 const dir=mkdtempSync(join(process.env.PI_SCRATCH_DIR||tmpdir(),'d1-publication-')); t.after(()=>rmSync(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
 const env={...Object.fromEntries(Object.entries(process.env).filter(([k])=>/^(path|systemroot|windir|temp|tmp|home|userprofile|appdata|localappdata|comspec|pathext|systemdrive|programfiles.*)$/i.test(k))),CI:'1',WRANGLER_SEND_METRICS:'false',WRANGLER_LOG_PATH:join(dir,'wrangler.log'),CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV:'false',NO_PROXY:'localhost,127.0.0.1',HTTPS_PROXY:'http://127.0.0.1:1',HTTP_PROXY:'http://127.0.0.1:1'};
 const wr=(args:string[])=>execFileSync(process.execPath,['node_modules/wrangler/bin/wrangler.js','d1',...args,'--local','--config','scripts/procurement-local.json','--persist-to',dir],{env:{...env,NODE_ENV:'test'},timeout:60000,encoding:'utf8',stdio:'pipe'});
 const read=(sql:string)=>JSON.parse(wr(['execute','DB','--json','--command',sql]));
 const file=(sql:string)=>{const path=join(dir,'publication.sql');writeFileSync(path,sql);return wr(['execute','DB','--json','--file',path]);};
 wr(['migrations','apply','DB']); read("INSERT INTO auth_accounts(id,issuer,subject,email) VALUES('owner','fixture','owner','private@example.invalid'),('dev','fixture','provider-id','private2@example.invalid')");
 const info={uuid:'00000000-0000-4000-8000-000000000001'};
 const opts=(action:string)=>({action,db:info.uuid,env:'preview',reason:'security-review',account:action==='bootstrap'?'owner':'dev'});
 const plan=(action:string)=>{
   const o=opts(action), lookup=workflow(o,info); assert(typeof lookup==='string');
   const snapshot=read(lookup), r=workflow(o,info,snapshot); assert(typeof r!=='string');
   assert.throws(()=>workflow({...o,confirm:r.key,proof:'wrong'},info,snapshot));
   const sql=workflow({...o,confirm:r.key,proof:r.proof},info,snapshot); assert(typeof sql==='string');assert(!sql.includes('@'));return sql;
 };
 assert.throws(()=>workflow({...opts('bootstrap'),env:'local'},info));assert.throws(()=>workflow(opts('bootstrap'),{uuid:'other'}));assert.throws(()=>workflow(opts('demote-admin'),info));assert.throws(()=>workflow({...opts('bootstrap'),account:'a@b'},info));assert.throws(()=>plan('grant-developer'));
 const boot=plan('bootstrap');file(boot);assert.throws(()=>plan('bootstrap'));assert.throws(()=>file(boot));
 const grant=plan('grant-developer');read("UPDATE auth_accounts SET subject='someone-else' WHERE id='dev'");assert.throws(()=>file(grant));read("UPDATE auth_accounts SET subject='provider-id' WHERE id='dev'");
 // Force the second statement to fail after the audit INSERT; check both tables.
 read("CREATE TRIGGER fail_grant BEFORE INSERT ON account_capability_grants BEGIN SELECT RAISE(ABORT,'test failure'); END");assert.throws(()=>file(grant));
 const val=(sql:string)=>Object.values(read(sql)[0].results[0])[0];assert.equal(val('SELECT count(*) FROM admin_audit_logs'),1);assert.equal(val('SELECT count(*) FROM account_capability_grants'),0);read('DROP TRIGGER fail_grant');
 const unused=plan('grant-developer');
 file(grant); const revoke=plan('revoke-developer');read('UPDATE account_capability_grants SET expires_at=expires_at+1');assert.throws(()=>file(revoke));read('UPDATE account_capability_grants SET expires_at=expires_at-1');file(revoke);assert.throws(()=>file(grant));assert.throws(()=>file(revoke));
 const audits=read('SELECT * FROM admin_audit_logs ORDER BY rowid')[0].results;assert.deepEqual(audits.map((a:{action:string})=>a.action),['bootstrap','grant-developer','revoke-developer']);assert.equal(new Set(audits.map((a:{id:string})=>a.id)).size,3);assert(!JSON.stringify(audits).includes('@'));
 const a=audits[2];assert.equal(a.actor_ref,'local-operator');assert.equal(a.target_ref,createHash('sha256').update(JSON.stringify(['account','dev'])).digest('hex'));assert.equal(a.reason,'security-review');assert.deepEqual(JSON.parse(a.after_state),read('SELECT starts_at,expires_at,revoked_at FROM account_capability_grants')[0].results[0]);assert.equal(val("SELECT count(*) FROM auth_accounts WHERE role='admin'"),1);
 // Recreate the exact pre-grant row state. This other, never-imported file has
 // an unused audit UUID: only its observed revision is now stale.
 read('DELETE FROM account_capability_grants');assert.throws(()=>file(unused));assert.equal(val('SELECT count(*) FROM account_capability_grants'),0);assert.equal(val('SELECT count(*) FROM admin_audit_logs'),3);
});

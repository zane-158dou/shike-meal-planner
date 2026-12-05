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
 const plan=(action:string, expiry?:string)=>{
   const o={...opts(action),...(expiry?{'expires-at':expiry}:{})}, lookup=workflow(o,info); assert(typeof lookup==='string');
   const snapshot=read(lookup), r=workflow(o,info,snapshot); assert(typeof r!=='string' && 'proof' in r);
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
 file(grant);
 const start=val('SELECT starts_at FROM account_capability_grants'), longExpiry=Date.now()+90*86400000;
 const renew=plan('renew-developer',new Date(longExpiry).toISOString());
 file(renew);assert.throws(()=>file(renew));
 assert.equal(val('SELECT starts_at FROM account_capability_grants'),start);
 assert.equal(val('SELECT expires_at FROM account_capability_grants'),longExpiry);
 assert.equal(val('SELECT count(*) FROM subscriptions'),0);assert.equal(val('SELECT count(*) FROM payment_orders'),0);
 const revoke=plan('revoke-developer');read('UPDATE account_capability_grants SET expires_at=expires_at+1');assert.throws(()=>file(revoke));read('UPDATE account_capability_grants SET expires_at=expires_at-1');file(revoke);assert.throws(()=>file(grant));assert.throws(()=>file(revoke));
 const audits=read('SELECT * FROM admin_audit_logs ORDER BY rowid')[0].results;assert.deepEqual(audits.map((a:{action:string})=>a.action),['bootstrap','grant-developer','renew-developer','revoke-developer']);assert.equal(new Set(audits.map((a:{id:string})=>a.id)).size,4);assert(!JSON.stringify(audits).includes('@'));
 const a=audits[3];assert.equal(a.actor_ref,'local-operator');assert.equal(a.target_ref,createHash('sha256').update(JSON.stringify(['account','dev'])).digest('hex'));assert.equal(a.reason,'security-review');assert.deepEqual(JSON.parse(a.after_state),read('SELECT starts_at,expires_at,revoked_at FROM account_capability_grants')[0].results[0]);assert.equal(val("SELECT count(*) FROM auth_accounts WHERE role='admin'"),1);
 // Recreate the exact pre-grant row state. This other, never-imported file has
 // an unused audit UUID: only its observed revision is now stale.
 read('DELETE FROM account_capability_grants');assert.throws(()=>file(unused));assert.equal(val('SELECT count(*) FROM account_capability_grants'),0);assert.equal(val('SELECT count(*) FROM admin_audit_logs'),4);
});

test('fixed expiry, inspect and renewal are bound to the reviewed grant and its production destination',()=>{
 const observed=Date.parse('2026-12-01T00:00:00Z'), expiry='2027-03-01T00:00:00Z';
 const info={uuid:'00000000-0000-4000-8000-000000000001'};
 const target={id:'fixture-dev',issuer:'https://example.invalid/auth/v1',subject:'provider-id',role:'user',admins:1,initialized:1,revision:null};
 const opts={db:info.uuid,env:'production',account:target.id,reason:'approved-testing'};
 const snapshot=(o:Record<string,string>,grant:object|null)=>{
   const lookup=workflow(o,info);assert.equal(typeof lookup,'string');
   const scope=/SELECT '([a-f0-9]{64})' AS scope/.exec(lookup as string)![1];
   return [{success:true,results:[{scope,observed,state:JSON.stringify({...target,grant})}]}];
 };
 const grant={...opts,action:'grant-developer','expires-at':expiry};
 const g=workflow(grant,info,snapshot(grant,null));
 assert.ok(typeof g!=='string' && 'after' in g);
 assert.equal(g.after.expires_at,Date.parse(expiry));
 assert.throws(()=>workflow({...grant,'expires-at':'2027-04-01T00:00:00Z'},info,snapshot(grant,null)));
 const inspect={...opts,action:'inspect-developer'};
 const i=workflow(inspect,info,snapshot(inspect,g.after));
 assert.ok(typeof i!=='string' && 'status' in i);
 assert.equal(i.status,'active');
 assert.equal(i.observed_at,new Date(observed).toISOString());
 assert.ok(!('key' in i));
 assert.throws(()=>workflow({...inspect,confirm:'test',proof:'test'},info,snapshot(inspect,g.after)));
 for(const value of ['2027-02-30T00:00:00Z','2027-03-01T00:00:00','2025-03-01T00:00:00Z']){
   const invalid={...grant,'expires-at':value};
   assert.throws(()=>workflow(invalid,info,snapshot(invalid,null)));
 }
 const renew={...opts,action:'renew-developer','expires-at':'2027-06-01T12:30:00Z'};
 const r=workflow(renew,info,snapshot(renew,g.after));
 assert.ok(typeof r!=='string' && 'proof' in r);
 assert.equal(r.after.starts_at,g.after.starts_at);
 assert.equal(r.after.expires_at,Date.parse(renew['expires-at']));
 const publication=workflow({...renew,confirm:r.key,proof:r.proof},info,snapshot(renew,g.after));
 assert.match(publication as string,/UPDATE account_capability_grants SET expires_at=/);
 assert.throws(()=>workflow(renew,info,snapshot(renew,{...g.after,revoked_at:observed})));
 assert.throws(()=>workflow({...grant,action:'renew-developer'},info,snapshot({...grant,action:'renew-developer'},g.after)));
});

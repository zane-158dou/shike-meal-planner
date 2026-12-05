import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuery, queryFor } from './worker.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

test('comparison accepts an exact positive official item code only', () => {
  const parse = (query) => parseQuery(new URL('https://example.com/api/v1/compare?' + query), 'compare');
  for (const value of ['', 'q=chicken', 'item_code=1&item_code=2', 'item_code=-1', 'item_code=1%20OR%201=1', 'item_code=1&state=constructor']) {
    assert.throws(() => parse(value));
  }
  const filters = parse('item_code=1&state=雪兰莪&area=雪邦&max_age_days=7&sort=price_asc');
  const query = queryFor('compare', filters);
  assert.match(query.sql, /WHERE l\.item_code = \?/);
  assert.deepEqual(query.args.slice(0, 4), [1, 'Selangor', 'Sepang', 6]);
});

test('price sorting and pagination use a stable tie-breaker', () => {
  const filters = parseQuery(new URL('https://example.com/api/v1/prices?item_code=1&page=2&limit=10&sort=price_desc'), 'prices');
  const {sql, args} = queryFor('prices', filters);
  assert.match(sql, /ORDER BY l\.price_sen DESC, l\.premise_code ASC/);
  assert.deepEqual(args.slice(-2), [11, 10]);
});

test('store search preserves Chinese location aliases', () => {
  const lookup = (q) => parseQuery(new URL('https://example.com/api/v1/premises?q=' + q), 'premises');
  assert.equal(lookup('吉隆坡').q, 'kuala lumpur');
  assert.equal(lookup('赛城').area, 'Cyberjaya');
  assert.equal(lookup('柔佛新山').q, 'johor bahru');
});

test('Cyberjaya searches both official state assignments unless a state is selected', () => {
  const lookup = (q) => parseQuery(new URL('https://example.com/api/v1/premises?' + q), 'premises');
  const all = lookup('area=Cyberjaya');
  assert.equal(all.state, null);
  assert.match(queryFor('premises', all).sql, /p\.state IN \('Selangor','W\.P\. Putrajaya'\)/);
  assert.equal(lookup('area=Cyberjaya&state=Putrajaya').state, 'W.P. Putrajaya');
});

test('a selected premise is validated and bound before sorting or limiting prices', () => {
  for (const route of ['prices','compare']) {
    const parse = (id) => parseQuery(new URL(`https://example.com/?item_code=114&premise_code=${id}`), route);
    for (const invalid of ['-1','0','8.4','abc','1&premise_code=2']) assert.throws(() => parse(invalid));
    const {sql,args}=queryFor(route,parse('8614'));
    assert.match(sql,/l\.item_code = \? AND p\.premise_code = \?/);assert.deepEqual(args.slice(0,2),[114,8614]);
  }
});

test('Worker SQL resolves all salt spellings to the exact lookup spec even with no quotes',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(readFileSync(new URL('./migrations/0001_procurement.sql',import.meta.url),'utf8'));
    db.prepare('INSERT INTO items VALUES (?,?,?,?,?,?)').run(1605,'GARAM HALUS BIASA (PELBAGAI JENAMA)','+-350g','BARANGAN BERBUNGKUS','REMPAH RATUS (BERBUNGKUS)','garam halus biasa');
    db.prepare('INSERT INTO ingredient_mapping VALUES (?,?,?)').run(1605,'zh','盐');
    for(const word of ['盐','食鹽','garam','SALT','table   salt']){
      const f=parseQuery(new URL('https://example.com/?'+new URLSearchParams({q:word})),'items'),{sql,args}=queryFor('items',f);
      assert.deepEqual(db.prepare(sql).all(...args).map(row=>[row.item_code,row.unit]),[[1605,'+-350g']]);
    }
    for(const route of ['prices','compare']){
      const f=parseQuery(new URL('https://example.com/?item_code=1605&area=Sepang&max_age_days=7'),route);
      const quote=queryFor(route,f),last=queryFor(route,f,true);
      assert.deepEqual(db.prepare(quote.sql).all(...quote.args),[]);
      assert.equal(db.prepare(last.sql).get(...last.args).last_date,null);
      assert.deepEqual(last.args,[1605,'Selangor','Sepang']);
    }
  } finally {db.close();}
});

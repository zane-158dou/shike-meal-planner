import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseQuery, queryFor } from './worker.mjs';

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

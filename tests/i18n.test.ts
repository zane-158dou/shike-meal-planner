import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import en from '../locales/en.json' with { type: 'json' };
import zh from '../locales/zh-CN.json' with { type: 'json' };
import { asLocale, mapKeywords, resolveLocale, translator } from '../lib/i18n.ts';

function keys(resource: Record<string, unknown>, prefix = ''): Map<string, string[]> {
  const result = new Map<string, string[]>();
  for (const [name, value] of Object.entries(resource)) {
    const key = `${prefix}${name}`;
    if (typeof value === 'string') {
      assert.ok(value.trim().length, `${key} must not be empty`);
      result.set(key, [...value.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort());
    } else if (Array.isArray(value)) {
      assert.ok(value.length && value.every(item => typeof item === 'string' && item.trim().length), key);
      result.set(key, ['list']);
    } else {
      assert.ok(value && typeof value === 'object', key);
      for (const entry of keys(value as Record<string, unknown>, `${key}.`)) result.set(...entry);
    }
  }
  return result;
}

test('the shared resources contain the same keys and interpolation variables', () => {
  assert.deepEqual(keys(en), keys(zh));
  const used = ['../components/shike-app.tsx', '../components/i18n-provider.tsx', '../components/language-switcher.tsx', '../app/layout.tsx', '../app/payments/result/page.tsx'];
  for (const path of used) {
    const source = readFileSync(new URL(path, import.meta.url), 'utf8');
    for (const match of source.matchAll(/\bt\(['"]([a-zA-Z]+\.[a-zA-Z]+)['"]/g)) {
      assert.ok(keys(en).has(match[1]), `Undefined shared message: ${match[1]} (${path})`);
    }
  }
});

test('choice, account, device, browser, and default locale are resolved in order', () => {
  assert.equal(resolveLocale({ selected: 'en', account: 'zh-CN', stored: 'zh-CN', browser: 'zh' }), 'en');
  assert.equal(resolveLocale({ account: 'zh-CN', stored: 'en', browser: 'en-US' }), 'zh-CN');
  assert.equal(resolveLocale({ stored: 'en', browser: 'zh-Hans' }), 'en');
  assert.equal(resolveLocale({ stored: 'de', browser: 'zh-Hant-TW' }), 'zh-CN');
  assert.equal(resolveLocale({ browser: 'ms-MY' }), 'en');
  assert.equal(resolveLocale({}), 'zh-CN');
  assert.equal(asLocale('EN'), null);
});

test('system templates interpolate only declared placeholders and map suggestions are localized', () => {
  assert.equal(translator('en')('maps.nearbyProvider', { provider: 'Google Maps' }), 'Nearby Stores · Google Maps');
  assert.equal(translator('zh-CN')('maps.nearbyProvider', { provider: 'Google Maps' }), 'Google Maps附近门店');
  assert.equal(translator('en')('constructor.name'), 'constructor.name');
  assert.equal(mapKeywords('en')[0], 'Supermarket');
  assert.equal(mapKeywords('zh-CN')[0], '超市');
});

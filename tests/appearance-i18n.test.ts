import assert from 'node:assert/strict';
import test from 'node:test';
import { appearanceMessages } from '../locales/appearance-messages.ts';

test('appearance translates labels without changing theme keys', () => {
  assert.deepEqual(appearanceMessages['zh-CN'], { legend: '外观主题', light: '白天', dark: '夜晚', system: '跟随系统' });
  assert.deepEqual(appearanceMessages.en, { legend: 'Appearance Theme', light: 'Light', dark: 'Dark', system: 'Match System' });
});
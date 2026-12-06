import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import ts from 'typescript';
import { workspaceDetails, workspaceMessages } from '../locales/workspace-messages.ts';

const han = /\p{Script=Han}/u;
const attributes = new Set(['aria-label','aria-description','placeholder','title','alt']);
// The language menu names its own language. Provider/user strings are passed as
// data, never hardcoded as JSX; the browser test covers rendered guest flows.
const allowed = new Map([['components/language-switcher.tsx', new Set(['简体中文'])]]);

test('system JSX does not embed untranslated Chinese labels', () => {
  const failures: string[] = [];
  for (const folder of ['app','components','weavefox']) {
    const path = new URL(`../${folder}/`, import.meta.url);
    for (const name of readdirSync(path,{recursive:true}).map(String).filter(name=>name.endsWith('.tsx'))) {
      const filename = `${folder}/${name.replaceAll('\\','/')}`;
      const absolute = fileURLToPath(new URL(name.replaceAll('\\','/'),path));
      const source = ts.createSourceFile(filename,readFileSync(absolute,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
      function check(node:ts.Node) {
        const text = ts.isJsxText(node) ? node.text : ts.isStringLiteral(node) && ts.isJsxAttribute(node.parent) && attributes.has(node.parent.name.getText(source)) ? node.text : '';
        if (han.test(text) && !allowed.get(filename)?.has(text.trim())) failures.push(`${filename}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line+1}: ${text.trim()}`);
        ts.forEachChild(node,check);
      }
      check(source);
    }
  }
  assert.deepEqual(failures,[]);
});

test('workspace dictionaries have matching keys and English location and history copy', () => {
  for (const dictionary of [workspaceMessages,workspaceDetails]) {
    assert.deepEqual(Object.keys(dictionary.en).sort(),Object.keys(dictionary['zh-CN']).sort());
    for (const value of Object.values(dictionary.en)) if (typeof value === 'string') assert.doesNotMatch(value,han);
  }
  assert.equal(workspaceDetails.en.mapSearch('Google Maps','Market'),'Search Google Maps for “Market”');
});

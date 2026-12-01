import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const html = await readFile(new URL('../src/admin.html', import.meta.url), 'utf8');
const js = await readFile(new URL('../src/admin.js', import.meta.url), 'utf8');

test('newsroom login exposes a working CMS connection diagnostic', () => {
  assert.match(html, /id="connectionCheckBtn"/);
  assert.match(html, /id="connectionStatus"/);
  assert.match(js, /async function checkConnection\(\)/);
  assert.ok(js.includes("$('connectionCheckBtn').addEventListener('click',checkConnection);"));
});

test('every static admin.js DOM reference exists in the admin page', () => {
  const ids = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const references = new Set([...js.matchAll(/\$\(['"]([^'"]+)['"]\)/g)].map(match => match[1]));
  const missing = [...references].filter(id => !ids.has(id));
  assert.deepEqual(missing, [], 'admin.js references missing DOM IDs');
});

test('all admin navigation targets have matching dashboard views', () => {
  const panels = [...html.matchAll(/data-panel="([^"]+)"/g)].map(match => match[1]);
  const views = new Set([...html.matchAll(/data-view="([^"]+)"/g)].map(match => match[1]));
  for (const panel of panels) assert.ok(views.has(panel), 'missing data-view for '+panel);
  assert.ok(views.has('overview'));
});

test('admin assets use the deployed absolute admin paths', () => {
  assert.match(html, /src="\/admin\/config\.js"/);
  assert.match(html, /src="\/admin\/admin\.js"/);
  assert.match(html, /src="\/admin\/contributors\.js"/);
});

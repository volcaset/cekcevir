// İnternetsiz açılış: app.js'in yüklediği her dosya service worker listesinde olmalı.
// Biri eksikse uygulama ilk kurulumdan ya da güncellemeden sonra internetsiz boş açılır.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WWW = path.resolve(import.meta.dirname, '../www');

function importsOf(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const src = fs.readFileSync(file, 'utf8');
  for (const m of src.matchAll(/(?:from\s+|import\s+|new URL\()'(\.{1,2}\/[^']+\.(?:js|json))'/g)) {
    importsOf(path.resolve(path.dirname(file), m[1]), seen);
  }
  return seen;
}

test('app.js zincirindeki bütün dosyalar internetsiz listede', () => {
  const shell = fs.readFileSync(path.join(WWW, 'sw.js'), 'utf8').match(/APP_SHELL = \[([\s\S]*?)\];/)[1];
  const cached = new Set([...shell.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]));
  const needed = [...importsOf(path.join(WWW, 'js/app.js'))].map((f) => path.relative(WWW, f));
  assert.ok(needed.includes('js/engine/tatoeba.js'));
  assert.deepEqual(needed.filter((f) => !cached.has(f)), []);
  assert.deepEqual([...cached].filter((f) => f && !fs.existsSync(path.join(WWW, f))), []);
});

test('Sürüm numarası sw.js ve app.js içinde aynı', () => {
  const sw = fs.readFileSync(path.join(WWW, 'sw.js'), 'utf8').match(/cekcevir-v([\d.]+)'/)[1];
  const app = fs.readFileSync(path.join(WWW, 'js/app.js'), 'utf8').match(/APP_VERSION = '([\d.]+)'/)[1];
  assert.equal(sw, app);
});

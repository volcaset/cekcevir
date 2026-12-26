// Model dosyalarının 16 MB'lık parça özetlerini (sha256) çıkarır.
// Çıktı www/js/data/pack-hashes.js içine konur; uygulama inen her parçayı bununla karşılaştırır.
// Kullanım:
//   node hash-parts.mjs hf <modelId> <dosya...>      Hugging Face'ten, sabit commit ile
//   node hash-parts.mjs local <klasör> <modelId>     www/models altındaki parçalar
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const CHUNK = 16 * 1024 * 1024;
const sha = (b) => createHash('sha256').update(b).digest('hex');
const [mode, ...args] = process.argv.slice(2);

async function hashStream(stream) {
  const parts = [];
  let h = createHash('sha256');
  let inPart = 0;
  let size = 0;
  for await (let buf of stream) {
    size += buf.length;
    while (buf.length) {
      const take = Math.min(CHUNK - inPart, buf.length);
      h.update(buf.subarray(0, take));
      inPart += take;
      buf = buf.subarray(take);
      if (inPart === CHUNK) { parts.push(h.digest('hex')); h = createHash('sha256'); inPart = 0; }
    }
  }
  if (inPart) parts.push(h.digest('hex'));
  return { size, parts };
}

const out = { files: {} };
let id;
if (mode === 'hf') {
  const [modelId, ...files] = args;
  id = modelId;
  const info = await (await fetch(`https://huggingface.co/api/models/${modelId}`)).json();
  out.revision = info.sha;
  for (const f of files) {
    const res = await fetch(`https://huggingface.co/${modelId}/resolve/${info.sha}/${f}`);
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    out.files[f] = await hashStream(res.body);
  }
} else {
  const [dir, modelId] = args;
  id = modelId;
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  for (const [f, m] of Object.entries(manifest.files)) {
    const names = m.parts ? Array.from({ length: m.parts }, (_, i) => `${f}.${String(i).padStart(3, '0')}`) : [f];
    out.files[f] = { size: m.size, parts: names.map((n) => sha(fs.readFileSync(path.join(dir, n)))) };
  }
}
console.log('HASH ' + JSON.stringify({ [id]: out }));

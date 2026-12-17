// Ses tanıma ölçümü: Google FLEURS (gerçek konuşma kayıtları), tarayıcıdakiyle aynı Transformers.js + 8-bit modeller.
// Kullanım: node asr.mjs <ar|tr> <fleurs_dir> <N> <model[@dtype]> ...
import { pipeline, env } from '@huggingface/transformers';
import fs from 'node:fs';
env.cacheDir = '/tmp/hf';
const [lang, dir, N, ...models] = process.argv.slice(2);
const rows = fs.readFileSync(`${dir}/test.tsv`, 'utf8').trim().split('\n').map((l) => l.split('\t'));
const sel = rows.filter((r) => fs.existsSync(`${dir}/test/${r[1]}`)).slice(0, +N);
console.log('kayıt', sel.length);
function wav(p) {
  const b = fs.readFileSync(p); let o = 12; let rate = 16000; let data = null;
  while (o < b.length) {
    const id = b.toString('ascii', o, o + 4); const sz = b.readUInt32LE(o + 4);
    if (id === 'fmt ') rate = b.readUInt32LE(o + 12);
    if (id === 'data') { data = b.subarray(o + 8, o + 8 + sz); break; }
    o += 8 + sz + (sz & 1);
  }
  const n = data.length / 2; const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = data.readInt16LE(i * 2) / 32768;
  if (rate !== 16000) throw new Error('rate ' + rate);
  return f;
}
const normAr = (s) => s.replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const normTr = (s) => s.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, ' ').replace(/\s+/g, ' ').trim();
const norm = lang === 'ar' ? normAr : normTr;
const lev = (a, b) => {
  let p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    for (let j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    p = c;
  }
  return p[b.length];
};
for (const spec of models) {
  const [m, dtype] = spec.split('@');
  let asr;
  try { asr = await pipeline('automatic-speech-recognition', m, { dtype: dtype || 'q8' }); } catch (e) { console.log(m, 'YÜKLENEMEDİ', String(e.message).slice(0, 200)); continue; }
  let we = 0, wn = 0, ce = 0, cn = 0; const t0 = Date.now(); const ex = [];
  for (const r of sel) {
    const ref = norm(r[2] || r[3]);
    const res = await asr(wav(`${dir}/test/${r[1]}`), { language: lang === 'ar' ? 'arabic' : 'turkish', task: 'transcribe', chunk_length_s: 30 });
    const hyp = norm(res.text || '');
    we += lev(hyp.split(' '), ref.split(' ')); wn += ref.split(' ').length;
    ce += lev([...hyp.replace(/ /g, '')], [...ref.replace(/ /g, '')]); cn += ref.replace(/ /g, '').length;
    if (ex.length < 3) ex.push([ref, hyp]);
  }
  console.log(`## ${lang} ${spec}: WER %${(100 * we / wn).toFixed(1)} CER %${(100 * ce / cn).toFixed(1)} (${((Date.now() - t0) / sel.length / 1000).toFixed(1)} sn/kayıt)`);
  for (const [r, h] of ex) console.log('   ref:', r, '\n   hyp:', h);
  await asr.dispose?.();
}

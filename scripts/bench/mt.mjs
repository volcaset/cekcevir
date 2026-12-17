// Çeviri ölçümü: FLEURS cümleleri (aynı cümlenin Türkçe ve Arapça hali), chrF.
// Kullanım: node mt.mjs <tr_tr/test.tsv> <ar_eg/test.tsv> <N>
import { pipeline, env } from '@huggingface/transformers';
import fs from 'node:fs';
env.cacheDir = '/tmp/hf';
env.localModelPath = '/tmp/lite/';
const [trTsv, arTsv, N] = process.argv.slice(2);
const read = (p) => new Map(fs.readFileSync(p, 'utf8').trim().split('\n').map((l) => l.split('\t')).map((r) => [r[0], r[2]]));
const tr = read(trTsv); const ar = read(arTsv);
const ids = [...tr.keys()].filter((k) => ar.has(k)).slice(0, +N);
const TR = ids.map((k) => tr.get(k)); const AR = ids.map((k) => ar.get(k));
console.log('cümle', ids.length);
// chrF (karakter 1-6 gram, beta 2)
function chrf(hyps, refs) {
  const ng = (s, n) => { const m = new Map(); const t = s.replace(/\s+/g, ''); for (let i = 0; i + n <= t.length; i++) { const g = t.slice(i, i + n); m.set(g, (m.get(g) || 0) + 1); } return m; };
  let P = 0, R = 0;
  for (let n = 1; n <= 6; n++) {
    let match = 0, hl = 0, rl = 0;
    for (let i = 0; i < hyps.length; i++) {
      const h = ng(hyps[i], n), r = ng(refs[i], n);
      for (const [g, c] of h) { hl += c; match += Math.min(c, r.get(g) || 0); }
      for (const c of r.values()) rl += c;
    }
    P += hl ? match / hl : 0; R += rl ? match / rl : 0;
  }
  P /= 6; R /= 6;
  return P + R ? 100 * (5 * P * R) / (4 * P + R) : 0;
}
const cache = new Map();
const get = async (m) => { if (!cache.has(m)) cache.set(m, await pipeline('translation', m, { dtype: 'q8' })); return cache.get(m); };
const run = async (steps, xs) => {
  const out = [];
  for (const x of xs) {
    let t = x;
    for (const s of steps) {
      const p = await get(s.m);
      t = (await p(t, { max_new_tokens: 256, ...(s.src ? { src_lang: s.src, tgt_lang: s.tgt } : {}) }))[0].translation_text;
    }
    out.push(t);
  }
  return out;
};
const systems = {
  'tr>ar': {
    'telefon (OPUS tr-ar)': [{ m: 'cc/opus-mt-tr-ar' }],
    'ingilizce uzerinden (big tr-en + en-ar)': [{ m: 'Xenova/opus-mt-tc-big-tr-en' }, { m: 'Xenova/opus-mt-en-ar' }],
    'NLLB-600M': [{ m: 'Xenova/nllb-200-distilled-600M', src: 'tur_Latn', tgt: 'arb_Arab' }],
    'M2M100-418M': [{ m: 'Xenova/m2m100_418M', src: 'tr', tgt: 'ar' }],
  },
  'ar>tr': {
    'telefon (OPUS ar-tr)': [{ m: 'cc/opus-mt-ar-tr' }],
    'ingilizce uzerinden (ar-en + big en-tr)': [{ m: 'Xenova/opus-mt-ar-en' }, { m: 'onnx-community/opus-mt-tc-big-en-tr' }],
    'NLLB-600M': [{ m: 'Xenova/nllb-200-distilled-600M', src: 'arb_Arab', tgt: 'tur_Latn' }],
    'M2M100-418M': [{ m: 'Xenova/m2m100_418M', src: 'ar', tgt: 'tr' }],
  },
};
for (const [d, sys] of Object.entries(systems)) {
  const [src, ref] = d === 'tr>ar' ? [TR, AR] : [AR, TR];
  for (const [name, steps] of Object.entries(sys)) {
    try {
      const t0 = Date.now(); const hyp = await run(steps, src);
      console.log(`## ${d} ${name}: chrF ${chrf(hyp, ref).toFixed(1)} (${((Date.now() - t0) / src.length).toFixed(0)} ms/cümle)`);
      for (let i = 0; i < 2; i++) console.log('   src:', src[i], '\n   hyp:', hyp[i]);
    } catch (e) { console.log(d, name, 'HATA', String(e.message).slice(0, 200)); }
  }
}

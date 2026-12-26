// Güven puanı gerçekten hatayı gösteriyor mu? FLEURS kayıtlarıyla, uygulamadaki modülle ölçer.
// Kullanım: node confidence.mjs <ar|tr> <fleurs_dir> <N> <snr|clean>
// snr: arka plana 3 başka konuşmacı karıştırılır (kalabalık ortam benzetimi, dB)
import { pipeline, env } from '@huggingface/transformers';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createCollector, confidenceProcessors, wordScores, meanProbability } from '../../www/js/engine/stt-confidence.js';
import { normalize } from '../../www/js/engine/translator.js';

env.cacheDir = '/tmp/hf';
const [lang, dir, N, snr] = process.argv.slice(2);
const seen = new Set();
const rows = fs.readFileSync(`${dir}/test.tsv`, 'utf8').trim().split('\n').map((l) => l.split('\t'))
  .filter((r) => fs.existsSync(`${dir}/test/${r[1]}`) && !seen.has(r[0]) && seen.add(r[0]));
const sel = rows.slice(0, +N);
const noiseRows = rows.slice(+N);
const wav = (r) => {
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', `${dir}/test/${r[1]}`, '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  return new Float32Array(b.buffer, b.byteOffset, b.length / 4).slice();
};
const power = (x) => x.reduce((a, v) => a + v * v, 0) / x.length;
function addBabble(x, i) {
  const mix = new Float32Array(x.length);
  for (let k = 0; k < 3; k++) { const n = wav(noiseRows[(i * 3 + k) % noiseRows.length]); for (let j = 0; j < x.length; j++) mix[j] += n[j % n.length]; }
  const g = Math.sqrt(power(x) / (power(mix) * 10 ** (+snr / 10)));
  return x.map((v, j) => v + g * mix[j]);
}
// Sözcük hizalama: hangi tanınan sözcük doğru?
function align(hyp, ref) {
  const D = Array.from({ length: hyp.length + 1 }, (_, i) => Array.from({ length: ref.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= hyp.length; i++) for (let j = 1; j <= ref.length; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + (hyp[i - 1] === ref[j - 1] ? 0 : 1));
  const ok = new Array(hyp.length).fill(false);
  let i = hyp.length; let j = ref.length;
  while (i && j) {
    if (D[i][j] === D[i - 1][j - 1] + (hyp[i - 1] === ref[j - 1] ? 0 : 1)) { ok[i - 1] = hyp[i - 1] === ref[j - 1]; i--; j--; } else if (D[i][j] === D[i - 1][j] + 1) i--; else j--;
  }
  return { errors: D[hyp.length][ref.length], ok };
}

const lib = await import('@huggingface/transformers');
const asr = await pipeline('automatic-speech-recognition', 'onnx-community/whisper-small', { dtype: 'q8' });
const out = []; const words = [];
const t0 = Date.now();
for (const [i, r] of sel.entries()) {
  let x = wav(r);
  if (x.length > 16000 * 29) continue;
  if (snr !== 'clean') x = addBabble(x, i);
  const c = createCollector();
  const res = await asr(x, { language: lang === 'ar' ? 'arabic' : 'turkish', task: 'transcribe', no_repeat_ngram_size: 4, logits_processor: confidenceProcessors(lib, c) });
  const ref = normalize(r[2] || r[3], lang).split(' ');
  const hyp = normalize(res.text, lang).split(' ').filter(Boolean);
  const a = align(hyp, ref);
  out.push({ mean: +meanProbability(c.steps).toFixed(3), errors: a.errors, words: ref.length, seconds: +(x.length / 16000).toFixed(1), said: hyp.length });
  const ws = wordScores(c.steps, (ids) => asr.tokenizer.decode(ids, { skip_special_tokens: true }));
  const flat = ws.flatMap((w) => normalize(w.text, lang).split(' ').filter(Boolean).map((t) => ({ t, p: w.p })));
  if (flat.length === hyp.length && flat.every((w, k) => w.t === hyp[k])) flat.forEach((w, k) => words.push([+w.p.toFixed(3), a.ok[k] ? 1 : 0]));
}
const wer = (l) => (l.length ? (100 * l.reduce((a, o) => a + o.errors, 0) / l.reduce((a, o) => a + o.words, 0)).toFixed(1) : '-');
console.log(`## ${lang} ${snr}: kayıt ${out.length}, WER %${wer(out)}, ${((Date.now() - t0) / out.length / 1000).toFixed(1)} sn/kayıt`);
for (const t of [0.4, 0.5, 0.6, 0.7, 0.8]) {
  const lo = out.filter((o) => o.mean < t); const hi = out.filter((o) => o.mean >= t);
  console.log(`cümle eşiği ${t}: altında ${lo.length} (WER %${wer(lo)}), üstünde ${hi.length} (WER %${wer(hi)})`);
}
const wrong = words.filter((w) => !w[1]).length;
for (const t of [0.2, 0.3, 0.4, 0.5, 0.6, 0.7]) {
  const f = words.filter((w) => w[0] < t); const hit = f.filter((w) => !w[1]).length;
  console.log(`sözcük eşiği ${t}: işaretlenen ${f.length}/${words.length}, işaretlenenin yanlış olma oranı %${(100 * hit / (f.length || 1)).toFixed(0)}, yakalanan hata %${(100 * hit / (wrong || 1)).toFixed(0)}`);
}
console.log('HAM', JSON.stringify(out));

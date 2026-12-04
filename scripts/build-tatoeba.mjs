// Tatoeba'dan Türkçe–Arapça cümle çiftlerini çıkarır -> www/data/tatoeba-tr-ar.json
// Kullanım: node scripts/build-tatoeba.mjs <tur_sentences.tsv> <ara_sentences.tsv> <links.csv> [arz_sentences.tsv]
// arz: Mısır Arapçası cümleleri (varsa ayrı liste olarak eklenir)
// Veri: Tatoeba (https://tatoeba.org), CC BY 2.0 FR.
import fs from 'node:fs';
import readline from 'node:readline';

const [turFile, araFile, linksFile, arzFile] = process.argv.slice(2);
const MAX_LEN = 90;

async function readSentences(file) {
  const map = new Map();
  const rl = readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity });
  for await (const line of rl) {
    const [id, , text] = line.split('\t');
    if (text && text.length <= MAX_LEN) map.set(id, text.trim());
  }
  return map;
}

const tur = await readSentences(turFile);
const ara = await readSentences(araFile);
const arz = arzFile && fs.existsSync(arzFile) ? await readSentences(arzFile) : new Map();
console.log('tur', tur.size, 'ara', ara.size, 'arz', arz.size);

// Bağlantıları oku: her cümlenin bağlı olduğu cümleler
const links = new Map();
const rl = readline.createInterface({ input: fs.createReadStream(linksFile), crlfDelay: Infinity });
for await (const line of rl) {
  const [a, b] = line.split('\t');
  if (tur.has(a) || ara.has(a) || arz.has(a) || tur.has(b) || ara.has(b) || arz.has(b)) {
    (links.get(a) || links.set(a, []).get(a)).push(b);
  }
}

// Bir Türkçe cümleye karşılık gelen hedef cümleler:
// 1) doğrudan bağlantı, 2) ara dil (çoğunlukla İngilizce) üzerinden
function targetsOf(turId, target) {
  const direct = new Set();
  const indirect = new Set();
  for (const b of links.get(turId) || []) {
    if (target.has(b)) direct.add(b);
    else if (!tur.has(b)) for (const c of links.get(b) || []) if (target.has(c)) indirect.add(c);
  }
  return [...direct, ...[...indirect].filter((x) => !direct.has(x))];
}

const keyTr = (t) => t.toLocaleLowerCase('tr').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
const keyAr = (t) => t.replace(/[ً-ْـ]/g, '').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();

function build(target, maxPerTr) {
  const out = [];
  const seen = new Set();
  let nDirect = 0;
  for (const [id, text] of tur) {
    const ts = targetsOf(id, target).slice(0, maxPerTr);
    for (const t of ts) {
      const k = keyTr(text) + '|' + keyAr(target.get(t));
      if (seen.has(k)) continue;
      seen.add(k);
      out.push([text, target.get(t)]);
      nDirect++;
    }
  }
  // Önce kısa cümleler; aynı Türkçe için ilk gelen (doğrudan çeviri) asıl karşılıktır
  return out.sort((x, y) => x[0].length - y[0].length);
}

const pairs = build(ara, 4);
const eg = build(arz, 4);
const out = {
  source: 'Tatoeba (https://tatoeba.org)',
  license: 'CC BY 2.0 FR',
  generated: new Date().toISOString().slice(0, 10),
  count: pairs.length,
  countEg: eg.length,
  // pairs: [Türkçe, fasih Arapça]; aynı Türkçe için birden çok Arapça yazılış olabilir
  pairs,
  // eg: [Türkçe, Mısır Arapçası]
  eg,
};
fs.mkdirSync('www/data', { recursive: true });
fs.writeFileSync('www/data/tatoeba-tr-ar.json', JSON.stringify(out));
console.log('pairs', pairs.length, 'eg', eg.length, 'boyut', Math.round(JSON.stringify(out).length / 1024), 'KB');

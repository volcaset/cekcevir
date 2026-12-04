// ÇekÇevir çeviri katmanı.
// Uygulamanın geri kalanı sadece translate() fonksiyonunu bilir.
// Adım 1: demo ifade sözlüğü (offline).
// Adım 2: NLLB-200 yapay zeka modeli (offline, tarayıcı içinde) buraya eklenecek;
//         sözlük, model indirilmemişken yedek olarak kalacak.
import { PHRASES } from '../data/phrases.js';
import { fixTurkish, splitSentences } from './prep.js';

const AR_DIACRITICS = /[ً-ٰٟـ]/g;

export function normalize(text, lang) {
  let s = (text || '').trim();
  if (lang === 'ar') {
    s = s.replace(AR_DIACRITICS, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');
  } else {
    s = s.toLocaleLowerCase(lang === 'tr' ? 'tr' : undefined);
  }
  return s.replace(/[?!.,;:؟،؛"'()]/g, '').replace(/\s+/g, ' ').trim();
}

const engines = [];

// Demo sözlük motoru
const phrasebook = {
  id: 'phrasebook',
  label: 'Demo sözlük',
  ready: true,
  async translate(text, from, to, opts = {}) {
    const key = normalize(text, from);
    if (!key) return null;
    const keysOf = (p) => [from, ...Object.keys(p).filter((k) => k.startsWith(from + '_'))];
    // Aynı sözler hem soru hem cümle olabilir ("Bagajı aç" / "Bagajı açayım mı?"): soru işareti uyanı seç
    const isQ = (t) => /[?؟]\s*$/.test(t || '');
    let hit = null;
    let srcKey = null;
    for (const p of PHRASES) {
      const k = keysOf(p).find((kk) => normalize(p[kk], from) === key);
      if (!k) continue;
      if (!hit) { hit = p; srcKey = k; }
      if (isQ(p[k]) === isQ(text)) { hit = p; srcKey = k; break; }
    }
    if (!hit) return null;
    const region = opts.regions?.[to];
    const out = (region && hit[`${to}_${region}`]) || hit[to];
    // source: kaynak cümlenin harekeli/düzgün hali (okunuş için)
    return out ? { text: out, engine: this.id, source: hit[srcKey] } : null;
  },
};
engines.push(phrasebook);

export function registerEngine(engine, { priority = false } = {}) {
  if (priority) engines.unshift(engine); else engines.push(engine);
}

export function activeEngines() { return engines.filter((e) => e.ready); }

// Türkçe karaktersiz yazım düzeltici (tatoeba.js cümle setinden kurar)
let turkishFixer = null;
export function setTurkishFixerProvider(fn) { turkishFixer = fn; }

async function runChain(text, from, to, opts, skip) {
  for (const engine of activeEngines()) {
    if (skip && skip(engine)) continue;
    try {
      const res = await engine.translate(text, from, to, opts);
      if (res && res.text) return res;
    } catch (err) {
      console.warn('[ÇekÇevir] motor hatası', engine.id, err);
    }
  }
  return null;
}

// Sırayla hazır motorları dener, ilk sonucu döner.
// opts.regions: { ar: 'EG' } gibi; lehçeye göre çeviri seçmek için
export async function translate(text, from, to, opts = {}) {
  let src = (text || '').trim();
  if (from === 'tr' && turkishFixer) {
    try { src = fixTurkish(src, await turkishFixer()); } catch (_) { /* düzeltici yoksa olduğu gibi */ }
  }
  const fixedNote = src !== text.trim() ? { source: src } : {};
  // Önce bütün metin: kullanıcı düzeltmesi, sözlük, cümle seti, yapay zeka
  const sentences = splitSentences(src);
  if (sentences.length < 2) {
    const res = await runChain(src, from, to, opts);
    return res ? { ...fixedNote, ...res } : null;
  }
  // Birden çok cümle: bütün hali hazır çevirilerde varsa onu kullan,
  // yoksa her cümleyi ayrı çevir (model uzun metinde cümle atlıyordu)
  const whole = await runChain(src, from, to, opts, (e) => e.id === 'ai');
  if (whole) return { ...fixedNote, ...whole };
  const parts = [];
  const sources = [];
  let engine = null;
  for (const s of sentences) {
    const r = await runChain(s, from, to, opts);
    if (!r) return null;
    parts.push(r.text);
    sources.push(r.source || s);
    engine = engine && engine !== r.engine ? 'mixed' : r.engine;
  }
  return { text: parts.join(' '), engine, source: sources.join(' ') };
}

// Cümle ekranı için: [{ cat, text, tr }] (lehçe varsa onu gösterir)
export function examplePhrases(lang, region) {
  return PHRASES.map((p) => ({ cat: p.cat, tr: p.tr, text: (region && p[`${lang}_${region}`]) || p[lang] })).filter((p) => p.text);
}

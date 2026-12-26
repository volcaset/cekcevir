// ÇekÇevir çeviri katmanı. Uygulamanın geri kalanı sadece translate() fonksiyonunu bilir.
// Öncelik sırası (resolver.js): kullanıcı düzeltmesi > hazır cümle > cümle seti > yapay zeka.
import { PHRASES } from '../data/phrases.js';
import { normalize } from './matching.js';
import { createResolver, indexSource } from './resolver.js';
import { userEntries } from './corrections.js';
import { tatoebaEntries, turkishFixer } from './tatoeba.js';
import { fixTurkish, splitSentences } from './prep.js';

// Hazır cümleler: kaynak dilin bütün yazılışları (lehçeler dahil) -> hedef ülkenin karşılığı
function phraseEntries(from, to, region) {
  const out = [];
  for (const p of PHRASES) {
    const text = (region && p[`${to}_${region}`]) || p[to];
    if (!text) continue;
    for (const k of Object.keys(p)) if (k === from || k.startsWith(from + '_')) out.push({ source: p[k], text });
  }
  return out;
}

const cache = new Map();
function cached(key, build) {
  if (!cache.has(key)) cache.set(key, build());
  return cache.get(key);
}

// Cümle seti yüklenemezse (ör. dosya eksik) hazır cümleler ve yapay zeka çalışmaya devam eder
async function loadCorpus(from, to) {
  try { return await tatoebaEntries(from, to); } catch (err) { console.warn('[ÇekÇevir] cümle seti yok', err); return []; }
}

async function resolverFor(from, to, region, ai) {
  const corpus = await loadCorpus(from, to);
  return createResolver({
    lang: from,
    ai: ai && ((text) => ai(text, from, to)),
    sources: [
      { id: 'user', entries: userEntries(from, to) },
      cached(`phrasebook:${from}>${to}:${region || ''}`, () => indexSource({ id: 'phrasebook', entries: phraseEntries(from, to, region) }, from)),
      corpus.length ? cached(`tatoeba:${from}>${to}`, () => indexSource({ id: 'tatoeba', entries: corpus }, from)) : { id: 'tatoeba', entries: [] },
    ],
  });
}

let aiEngine = null;
export function setAiEngine(fn) { aiEngine = fn; } // async (text, from, to) => string | null

const arabicRegion = (regions) => regions?.ar || null;

// opts.regions: { ar: 'EG' }: lehçeye göre karşılık seçmek için
// opts.literal: yakın eşleşme arama, yazılanı olduğu gibi çevir
// Döner: { text, engine, match: 'exact' | 'folded' | 'fuzzy' | 'ai', source } ya da null
export async function translate(text, from, to, opts = {}) {
  const raw = (text || '').trim();
  if (!raw) return null;
  let src = raw;
  if (from === 'tr') {
    try { src = fixTurkish(raw, await turkishFixer()); } catch (_) { /* düzeltici yoksa olduğu gibi */ }
  }
  const region = arabicRegion(opts.regions);
  const resolver = await resolverFor(from, to, region, aiEngine);
  const instant = (fixed, original) => {
    const hit = resolver.instant(fixed, { region, strict: true });
    if (hit || opts.literal) return hit;
    // Klavyesinde Türkçe harf olmayanın yazdığı: önce özgün haliyle ara
    return resolver.instant(original, { region }) || (fixed !== original ? resolver.instant(fixed, { region }) : null);
  };
  const viaAi = async (t) => {
    try {
      const out = await aiEngine?.(t, from, to);
      return out ? { text: out, engine: 'ai', match: 'ai', source: t } : null;
    } catch (err) {
      console.warn('[ÇekÇevir] yapay zeka hatası', err);
      return null;
    }
  };

  const whole = instant(src, raw);
  if (whole) return whole;
  // Birden çok cümle: her birini ayrı çevir (model uzun metinde cümle atlıyordu)
  const sentences = splitSentences(src);
  if (sentences.length < 2) return viaAi(src);
  const originals = splitSentences(raw);
  const parts = [];
  for (const [i, s] of sentences.entries()) {
    const r = instant(s, originals[i] ?? s) || await viaAi(s);
    if (!r) return null;
    parts.push(r);
  }
  const engines = new Set(parts.map((p) => p.engine));
  const order = ['fuzzy', 'folded', 'ai', 'exact'];
  return {
    text: parts.map((p) => p.text).join(' '),
    engine: engines.size > 1 ? 'mixed' : parts[0].engine,
    match: order.find((m) => parts.some((p) => p.match === m)),
    source: parts.map((p) => p.source).join(' '),
  };
}

// Bu metin hazır çevirilerden biriyle birebir aynı mı? (ses tanımayı doğrulamak için)
export async function isKnownSentence(text, from, to) {
  const resolver = await resolverFor(from, to, null, null);
  return !!resolver.instant(text, { strict: true });
}

// Cümle ekranı için: [{ cat, text, tr }] (lehçe varsa onu gösterir)
export function examplePhrases(lang, region) {
  return PHRASES.map((p) => ({ cat: p.cat, tr: p.tr, text: (region && p[`${lang}_${region}`]) || p[lang] })).filter((p) => p.text);
}

export { normalize };

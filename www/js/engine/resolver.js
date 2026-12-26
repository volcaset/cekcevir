// Çeviri öncelik sırası: kullanıcı düzeltmesi > tam eşleşme > yakın eşleşme > yapay zeka.
// Bütün kaynakların tam eşleşmesi, herhangi bir yakın eşleşmeden önce gelir. Yoksa hazır
// cümledeki "gidiyorsun", cümle setindeki "gidiyordun"un önüne geçerdi.
import { normalize, closeEnough, allowedTypos } from './matching.js';

const TR_SPECIAL = /[çğıöşüâîû]/;
const strictTr = (t) => t.toLocaleLowerCase('tr').replace(/[?!.,;:'"()…’\-]/g, ' ').replace(/\s+/g, ' ').trim();

// normalize() "öldü" ile "oldu"yu aynı yapar. Kaynak yazımla karşılaştırıp ayırır:
//   'exact'  yazım aynı
//   'folded' kullanıcı hiç Türkçe harf kullanmamış (yabancı klavye): kabul, ama belirsiz
//   null     kullanıcı Türkçe harf kullanmış ve farklı bir sözcük yazmış
export function spelling(input, source, lang) {
  if (lang !== 'tr') return 'exact';
  const a = strictTr(input);
  const b = strictTr(source);
  if (a === b) return 'exact';
  if (!TR_SPECIAL.test(a)) return 'folded';
  // Uzatılmış harf ("teşekkürlerrr") farkı yazım farkı sayılmaz
  const squeeze = (s) => s.replace(/(\p{L})\1+/gu, '$1').replace(/[âîû]/g, (c) => ({ â: 'a', î: 'i', û: 'u' }[c]));
  return squeeze(a) === squeeze(b) ? 'exact' : null;
}

// Kaynak: { id, entries: [{ source, text, region? }] }
export function indexSource({ id, entries }, lang) {
  const byKey = new Map();
  const byLength = new Map();
  for (const e of entries) {
    const key = normalize(e.source, lang);
    if (!key) continue;
    if (byKey.has(key)) { byKey.get(key).push(e); continue; }
    byKey.set(key, [e]);
    if (!byLength.has(key.length)) byLength.set(key.length, []);
    byLength.get(key.length).push(key);
  }
  return { id, byKey, byLength };
}

const pickRegion = (list, region) => list.find((e) => e.region && e.region === region) || list.find((e) => !e.region) || null;

const isQuestion = (t) => /[?؟]\s*$/.test(t);

function lookup(index, key, input, lang, region) {
  // Aynı sözler hem soru hem cümle olabilir ("Bagajı aç" / "Bagajı açayım mı?"): soru işareti uyan önce
  const list = [...(index.byKey.get(key) || [])].sort((a, b) => (isQuestion(b.source) === isQuestion(input)) - (isQuestion(a.source) === isQuestion(input)));
  const hits = list.map((e) => ({ e, how: spelling(input, e.source, lang) })).filter((h) => h.how);
  for (const how of ['exact', 'folded']) {
    const e = pickRegion(hits.filter((h) => h.how === how).map((h) => h.e), region);
    if (e) return { e, how };
  }
  return null;
}

function nearest(index, key, lang, region) {
  const max = allowedTypos(key);
  if (!max) return null;
  for (let d = 0; d <= max; d++) {
    for (const len of d ? [key.length - d, key.length + d] : [key.length]) {
      const k = (index.byLength.get(len) || []).find((cand) => closeEnough(key, cand, lang));
      const e = k && pickRegion(index.byKey.get(k), region);
      if (e) return e;
    }
  }
  return null;
}

// sources öncelik sırasındadır: [kullanıcı, hazır cümle, cümle seti]; ham ya da indexSource() çıktısı
// ai: async (text) => string | null
export function createResolver({ sources, ai, lang }) {
  const indexes = sources.map((s) => (s.byKey ? s : indexSource(s, lang)));
  // strict: yalnızca birebir aynı yazım
  const instant = (text, { region, strict = false } = {}) => {
    const key = normalize(text, lang);
    if (!key) return null;
    let folded = null;
    for (const ix of indexes) {
      const hit = lookup(ix, key, text, lang, region);
      if (hit?.how === 'exact') return { text: hit.e.text, engine: ix.id, match: 'exact', source: hit.e.source };
      if (hit && !folded) folded = { text: hit.e.text, engine: ix.id, match: 'folded', source: hit.e.source };
    }
    if (strict) return null;
    if (folded) return folded;
    for (const ix of indexes) {
      const e = nearest(ix, key, lang, region);
      // Ekranda "Şöyle anladım: …" diye gösterilir, kullanıcı tek dokunuşla geri alabilir
      if (e) return { text: e.text, engine: ix.id, match: 'fuzzy', source: e.source };
    }
    return null;
  };
  return {
    instant, // eşzamanlı: arayüz sonucu hemen çizebilir
    async resolve(text, opts) {
      const hit = instant(text, opts);
      if (hit) return hit;
      const out = await ai?.(text);
      return out ? { text: out, engine: 'ai', match: 'ai' } : null;
    },
  };
}

// Tatoeba cümle seti motoru: insanların çevirdiği ~26 bin Türkçe–Arapça cümle.
// Cümle birebir eşleşirse yapay zekadan önce bu kullanılır (daha doğal sonuç).
// Veri: Tatoeba (https://tatoeba.org), CC BY 2.0 FR.
import { normalize, setTurkishFixerProvider, allowedTypos, closeEnough, addKnownWords } from './translator.js';
import { buildTurkishFixer } from './prep.js';
import { PHRASES } from '../data/phrases.js';

let maps = null;
let loading = null;

function load() {
  if (maps) return Promise.resolve(maps);
  if (!loading) {
    loading = fetch(new URL('../../data/tatoeba-tr-ar.json', import.meta.url))
      .then((r) => r.json())
      .then((d) => {
        const trAr = new Map();
        const arTr = new Map();
        // Fasih Arapça: Türkçe -> ilk (asıl) çeviri; her Arapça yazılış -> Türkçe
        for (const [tr, ar] of d.pairs) {
          const kt = normalize(tr, 'tr');
          const ka = normalize(ar, 'ar');
          if (!trAr.has(kt)) trAr.set(kt, ar);
          if (!arTr.has(ka)) arTr.set(ka, tr);
        }
        // Mısır Arapçası cümleleri: Arapça -> Türkçe tanıma için
        for (const [tr, ar] of d.eg || []) {
          const ka = normalize(ar, 'ar');
          if (!arTr.has(ka)) arTr.set(ka, tr);
        }
        // Yazım hatası araması için uzunluğa göre gruplanmış anahtarlar
        const byLen = (m) => {
          const g = new Map();
          for (const k of m.keys()) { if (k.length < 10) continue; (g.get(k.length) || g.set(k.length, []).get(k.length)).push(k); }
          return g;
        };
        addKnownWords('tr', trAr.keys());
        addKnownWords('ar', arTr.keys());
        maps = { tr: trAr, ar: arTr, trSentences: d.pairs.map((p) => p[0]), lens: { tr: byLen(trAr), ar: byLen(arTr) } };
        return maps;
      })
      .catch((err) => { loading = null; throw err; });
  }
  return loading;
}

export const tatoebaEngine = {
  id: 'tatoeba',
  label: 'Tatoeba cümle seti',
  ready: true,
  async translate(text, from, to) {
    if (!((from === 'tr' && to === 'ar') || (from === 'ar' && to === 'tr'))) return null;
    const m = await load();
    const key = normalize(text, from);
    let hit = m[from].get(key);
    if (!hit && allowedTypos(key)) {
      // Küçük yazım hatası: aynı uzunluktaki ±2 anahtarlar arasında ara
      const max = allowedTypos(key);
      outer: for (let L = key.length - max; L <= key.length + max; L++) {
        for (const k of m.lens[from].get(L) || []) {
          if (closeEnough(key, k, from)) { hit = m[from].get(k); break outer; }
        }
      }
    }
    return hit ? { text: hit, engine: 'tatoeba' } : null;
  },
};

// "nasilsin" -> "nasılsın": cümle setindeki Türkçe yazımlardan öğrenilir
let fixer = null;
setTurkishFixerProvider(async () => {
  if (!fixer) {
    const m = await load();
    fixer = buildTurkishFixer([...m.trSentences, ...PHRASES.map((p) => p.tr).filter(Boolean)]);
  }
  return fixer;
});

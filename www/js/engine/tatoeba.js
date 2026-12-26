// Tatoeba cümle seti: insanların çevirdiği 30.634 Türkçe–Arapça cümle ve 1.316 Mısır Arapçası cümle.
// Veri: Tatoeba (https://tatoeba.org), CC BY 2.0 FR.
import { addKnownWords, normalize } from './matching.js';
import { buildTurkishFixer } from './prep.js';
import { PHRASES } from '../data/phrases.js';

let loading = null;
function load() {
  if (!loading) {
    loading = fetch(new URL('../../data/tatoeba-tr-ar.json', import.meta.url))
      .then((r) => r.json())
      .then((d) => {
        const all = [...d.pairs, ...(d.eg || [])];
        addKnownWords('tr', all.map(([tr]) => normalize(tr, 'tr')));
        addKnownWords('ar', all.map(([, ar]) => normalize(ar, 'ar')));
        return d;
      })
      .catch((err) => { loading = null; throw err; });
  }
  return loading;
}

export async function tatoebaEntries(from, to) {
  const d = await load();
  if (from === 'tr' && to === 'ar') return d.pairs.map(([tr, ar]) => ({ source: tr, text: ar }));
  // Mısır Arapçası cümleleri yalnızca Arapçadan Türkçeye: tanıma için
  if (from === 'ar' && to === 'tr') return [...d.pairs, ...(d.eg || [])].map(([tr, ar]) => ({ source: ar, text: tr }));
  return [];
}

// "nasilsin" -> "nasılsın": cümle setindeki Türkçe yazımlardan öğrenilir
let fixer = null;
export async function turkishFixer() {
  if (!fixer) {
    const d = await load();
    fixer = buildTurkishFixer([...d.pairs.map((p) => p[0]), ...PHRASES.map((p) => p.tr).filter(Boolean)]);
  }
  return fixer;
}

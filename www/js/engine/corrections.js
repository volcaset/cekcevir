// Kullanıcı düzeltmeleri ("Çeviriyi düzenle").
// Cihazda saklanır ve çeviride her şeyden önce kullanılır. Arapça karşılık ülkeye özeldir:
// Mısır için yazılan düzeltme Suudi Arabistan seçiliyken çıkmaz.
import { normalize } from './matching.js';

const KEY = 'cc:corrections';

function load() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (_) { return {}; }
}

const spellingKey = (text) => text.trim().toLocaleLowerCase('tr').replace(/[?!.,;:؟،؛]/g, '').replace(/\s+/g, ' ');

export function saveCorrection(source, from, to, fixed, region = null) {
  const all = load();
  // "öldü" ve "oldu" ayrı kayıtlardır: anahtar yazımı korur
  const key = `${from}>${to}:${region || ''}:${from === 'tr' ? spellingKey(source) : normalize(source, from)}`;
  // Aynı cümlenin eski sürümdeki (ülkesiz) kaydı yenisiyle çakışmasın
  for (const [k, c] of Object.entries(all)) {
    if (c.from === from && c.to === to && !c.region && spellingKey(c.source) === spellingKey(source)) delete all[k];
  }
  if (fixed?.trim()) all[key] = { source, from, to, region, text: fixed.trim(), at: Date.now() };
  else delete all[key];
  try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch (_) { return false; }
}

// resolver.js kaynağı; en yeni düzeltme önce
export function userEntries(from, to) {
  return Object.values(load())
    .filter((c) => c.from === from && c.to === to)
    .sort((a, b) => (b.at || 0) - (a.at || 0))
    .map((c) => ({ source: c.source, text: c.text, region: c.region || undefined }));
}

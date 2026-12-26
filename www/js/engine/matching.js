// Metin eşleştirme temelleri: yazım farklarını yok sayan anahtar ve güvenli yazım toleransı.
// translator.js, resolver.js ve tatoeba.js ortak kullanır.
import { PHRASES } from '../data/phrases.js';

const AR_DIACRITICS = /[ً-ٰٟـ]/g;

// Eşleştirme anahtarı: yazım farklılıklarını yok sayar.
// Türkçe: büyük/küçük harf, Türkçe karakterler (ı/i, ş/s…), uzatılmış harfler ("merhabaaa")
// Arapça: harekeler, hemze biçimleri (أ إ آ ء ؤ ئ), ة/ه, ى/ي, uzatma çizgisi
export function normalize(text, lang) {
  let s = (text || '').trim();
  if (lang === 'ar') {
    s = s.replace(AR_DIACRITICS, '').replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي');
  } else {
    s = s.toLocaleLowerCase(lang === 'tr' ? 'tr' : undefined);
    if (lang === 'tr') {
      s = s.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
        .replace(/[âà]/g, 'a').replace(/[îì]/g, 'i').replace(/[ûù]/g, 'u');
    }
  }
  s = s.replace(/(\p{L})\1{2,}/gu, '$1'); // "merhabaaa" -> "merhaba"
  s = s.replace(/(\d)[.:,](?=\d)/g, '$1'); // "06.30" = "06:30" = "0630"
  return s.replace(/[?!.,;:؟،؛"'()«»“”‘’…\-]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Küçük yazım hatalarına izin veren eşleştirme: anahtar uzunsa 1 (çok uzunsa 2) harf farkı.
// Kısa cümlelerde kapalı: "gel" / "geç" gibi farklı anlamlar karışmasın.
export function allowedTypos(key) {
  if (key.length >= 24) return 2;
  if (key.length >= 10) return 1;
  return 0;
}
export function editDistance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}
// Olumsuzluk eki anlamı tersine çevirir: "seviyorum" / "sevmiyorum" asla eşleşmesin.
const NEGATIVE = /m[iu]yor|m[ae](?:z|m|y|d[iu]|m[iu]s|sin|l[iu]|den|dan|k)|[ae]m(?=[ae]|[iu]yor)/;
const isNegative = (w) => NEGATIVE.test(w);

// Cümle setinde geçen bütün sözcükler (tatoeba.js doldurur). Bilinen bir sözcük
// yazım hatası sayılmaz: "geldim" yazan "gelsem" demek istememiştir.
const knownWords = { tr: new Set(), ar: new Set() };
export function addKnownWords(lang, keys) {
  if (!knownWords[lang]) knownWords[lang] = new Set();
  for (const k of keys) for (const w of k.split(' ')) knownWords[lang].add(w);
}

for (const lang of ['tr', 'ar']) {
  addKnownWords(lang, PHRASES.flatMap((p) => Object.keys(p).filter((k) => k === lang || k.startsWith(lang + '_')).map((k) => normalize(p[k], lang))));
}

// Sözcük sayısı aynı olmalı; farklı sözcüklerde ilk harf ve son 2 harf aynı kalmalı.
// Türkçede ekler sözcük sonunda: "geldim" / "geldin" anlam değiştirir, eşleşmesin.
// a: kullanıcının yazdığı, b: hazır cümle. Rakam içeren sözcükler birebir aynı olmalı (fiyat, saat).
export function closeEnough(a, b, lang) {
  const max = allowedTypos(a);
  if (!max || Math.abs(a.length - b.length) > max) return false;
  const wa = a.split(' ');
  const wb = b.split(' ');
  if (wa.length !== wb.length) return false;
  let total = 0;
  for (let i = 0; i < wa.length; i++) {
    const x = wa[i]; const y = wb[i];
    if (x === y) continue;
    if (x.length < 4 || y.length < 4 || x[0] !== y[0] || x.slice(-2) !== y.slice(-2)) return false;
    if (/\d/.test(x + y)) return false;
    if (lang && knownWords[lang]?.has(x)) return false;
    if (lang !== 'ar' && isNegative(x) !== isNegative(y)) return false;
    total += editDistance(x, y, max - total);
    if (total > max) return false;
  }
  return total > 0 && total <= max;
}

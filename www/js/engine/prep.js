// Yapay zekaya gitmeden önce metni hazırlar, çıktıyı temizler.
// 1) Türkçe karaktersiz yazım düzeltme: "tesekkur ederim" -> "teşekkür ederim"
// 2) Mısır ağzı -> fasih Arapça: "عايز أروح فين" -> "أريد أذهب أين"
//    (çeviri modeli fasih Arapçayla eğitildi; Mısır ağzını yanlış anlıyordu)
// 3) Uzun metni cümlelere bölme: model birleşik metinde cümle atlıyordu
// 4) Çıktı temizliği: altyazı verisinden gelen "- " çizgileri, fazladan diyalog

// ---------- Türkçe ----------
const TR_SPECIAL = /[çğıöşüÇĞİÖŞÜ]/;
const fold = (w) => w.replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u');

// Türkçe metinlerden "katlanmış biçim -> en sık doğru yazım" sözlüğü kurar
export function buildTurkishFixer(sentences) {
  const counts = new Map(); // folded -> Map(word -> n)
  for (const s of sentences) {
    for (const raw of s.toLocaleLowerCase('tr').split(/[^a-zçğıöşü]+/)) {
      if (raw.length < 2) continue;
      const f = fold(raw);
      let m = counts.get(f);
      if (!m) counts.set(f, (m = new Map()));
      m.set(raw, (m.get(raw) || 0) + 1);
    }
  }
  const best = new Map();
  for (const [f, m] of counts) {
    let top = null; let topN = 0; let total = 0;
    for (const [w, n] of m) { total += n; if (n > topN) { top = w; topN = n; } }
    // Sadece Türkçe harf içeren ve açık ara en sık olan yazımı kullan
    if (top !== f && topN / total >= 0.7 && !m.has(f)) best.set(f, top);
    else if (top !== f && topN / total >= 0.85) best.set(f, top);
  }
  return best;
}

// Metinde hiç Türkçe harf yoksa kelime kelime düzelt
export function fixTurkish(text, fixer) {
  if (!fixer || TR_SPECIAL.test(text)) return text;
  return text.replace(/[A-Za-z]+/g, (w) => {
    const lower = w.toLocaleLowerCase('tr');
    const hit = fixer.get(lower);
    if (!hit) return w;
    if (w[0] !== w[0].toLowerCase()) return hit.charAt(0).toLocaleUpperCase('tr') + hit.slice(1);
    return hit;
  });
}

// ---------- Mısır ağzı -> fasih ----------
// Önce kalıplar (çok kelimeli), sonra tek kelimeler. Anahtarlar harekesiz.
const EG_PHRASES = [
  ['عامل ايه', 'كيف حالك'], ['عاملة ايه', 'كيف حالك'], ['عاملين ايه', 'كيف حالكم'],
  ['مش عارف', 'لا أعرف'], ['مش عارفة', 'لا أعرف'], ['مش فاهم', 'لا أفهم'], ['مش فاهمة', 'لا أفهم'],
  ['الحساب كام', 'كم الحساب'], ['خلي بالك', 'انتبه'], ['خلى بالك', 'انتبه'],
  ['يلا بينا', 'هيا بنا'], ['انت منين', 'من أين أنت'], ['انتي منين', 'من أين أنت'],
  ['عايز اروح', 'أريد أن أذهب إلى'], ['عاوز اروح', 'أريد أن أذهب إلى'], ['عايزة اروح', 'أريد أن أذهب إلى'],
  ['عايزين نروح', 'نريد أن نذهب إلى'], ['على طول', 'مباشرة'], ['ولا حاجة', 'لا شيء'], ['مش مهم', 'ليس مهما'], ['مش كده', 'أليس كذلك'],
  ['بتتكلم عربي', 'هل تتكلم العربية'], ['بتتكلم تركي', 'هل تتكلم التركية'], ['بتتكلم انجليزي', 'هل تتكلم الإنجليزية'],
];
const EG_WORDS = {
  'عايز': 'أريد', 'عايزة': 'أريد', 'عاوز': 'أريد', 'عاوزة': 'أريد', 'عايزين': 'نريد', 'عاوزين': 'نريد',
  'فين': 'أين', 'منين': 'من أين', 'امتى': 'متى', 'ليه': 'لماذا', 'ايه': 'ماذا', 'مين': 'من',
  'ازاي': 'كيف', 'ازيك': 'كيف حالك', 'ازيكم': 'كيف حالكم', 'كام': 'كم', 'بكام': 'بكم',
  'ده': 'هذا', 'دا': 'هذا', 'دي': 'هذه', 'دول': 'هؤلاء', 'كده': 'هكذا', 'كدا': 'هكذا',
  'دلوقتي': 'الآن', 'دلوقت': 'الآن', 'بكرة': 'غدا', 'بكره': 'غدا', 'امبارح': 'أمس',
  'النهاردة': 'اليوم', 'النهارده': 'اليوم', 'اوي': 'جدا', 'قوي': 'جدا', 'كتير': 'كثيرا',
  'شوية': 'قليلا', 'شويه': 'قليلا', 'حاجة': 'شيء', 'حاجه': 'شيء', 'مفيش': 'لا يوجد', 'مافيش': 'لا يوجد',
  'ماعنديش': 'ليس لدي', 'معنديش': 'ليس لدي', 'معاك': 'معك', 'معاكي': 'معك', 'معايا': 'معي', 'ليا': 'لي',
  'عشان': 'لأن', 'علشان': 'لأن', 'لسه': 'ما زال', 'لسة': 'ما زال', 'برضه': 'أيضا', 'برضو': 'أيضا', 'كمان': 'أيضا',
  'تاني': 'مرة أخرى', 'استنى': 'انتظر', 'استنا': 'انتظر', 'استني': 'انتظري', 'تعالى': 'تعال',
  'اروح': 'أذهب', 'نروح': 'نذهب', 'تروح': 'تذهب', 'يروح': 'يذهب', 'رايح': 'ذاهب', 'رايحة': 'ذاهبة', 'رايحين': 'ذاهبون',
  'جاي': 'قادم', 'جاية': 'قادمة', 'عربية': 'سيارة', 'عربيه': 'سيارة', 'اتفضل': 'تفضل', 'اتفضلي': 'تفضلي',
  'معلش': 'عذرا', 'ماشي': 'حسنا', 'طيب': 'حسنا', 'ايوه': 'نعم', 'ايوة': 'نعم', 'ايوا': 'نعم', 'لا': 'لا', 'لأ': 'لا',
  'انت': 'أنت', 'انتي': 'أنت', 'احنا': 'نحن', 'هما': 'هم', 'هوه': 'هو', 'هيه': 'هي', 'مش': 'ليس',
  'بيتكلم': 'يتكلم', 'بتتكلم': 'تتكلم', 'بتكلم': 'أتكلم', 'بتعرف': 'تعرف', 'بيعرف': 'يعرف', 'عارف': 'أعرف', 'عارفة': 'أعرف',
  'فاهم': 'أفهم', 'فاهمة': 'أفهم', 'تعبان': 'متعب', 'تعبانة': 'متعبة', 'زعلان': 'حزين', 'زعلانة': 'حزينة',
  'كويس': 'جيد', 'كويسة': 'جيدة', 'كويسين': 'جيدون', 'وحش': 'سيء', 'وحشة': 'سيئة', 'حلو': 'جميل', 'حلوة': 'جميلة',
  'يلا': 'هيا', 'بتاعي': 'الخاص بي', 'بتاعك': 'الخاص بك', 'بتاعتي': 'الخاصة بي', 'بتاعتك': 'الخاصة بك',
  'فلوس': 'نقود', 'الفلوس': 'النقود', 'اوتوبيس': 'حافلة', 'الاوتوبيس': 'الحافلة', 'ميه': 'ماء', 'المية': 'الماء', 'الميه': 'الماء',
  'عيش': 'خبز', 'العيش': 'الخبز', 'اكل': 'طعام', 'الاكل': 'الطعام', 'دكتور': 'طبيب', 'الدكتور': 'الطبيب',
};
const arNorm = (s) => s.replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى(?=\s|$)/g, 'ي');
const EG_WORD_MAP = new Map(Object.entries(EG_WORDS).map(([k, v]) => [arNorm(k), v]));
const EG_MARKERS = new Set(['عايز', 'عايزة', 'عاوز', 'فين', 'منين', 'امتي', 'ليه', 'ايه', 'ازاي', 'ازيك', 'كام', 'بكام', 'ده', 'دي', 'دول', 'كده', 'دلوقتي', 'بكرة', 'بكره', 'امبارح', 'النهاردة', 'النهارده', 'اوي', 'مفيش', 'ماعنديش', 'معنديش', 'عشان', 'علشان', 'لسه', 'برضه', 'استني', 'معلش', 'ايوه', 'احنا', 'مش', 'بتاعي', 'بتاعك', 'كويس', 'معايا', 'شوية', 'حاجة', 'يلا', 'تعبان'].map(arNorm));

export function looksEgyptian(text) {
  return arNorm(text).split(/[^ء-ي]+/).some((w) => EG_MARKERS.has(w) || (/^[وف]/.test(w) && EG_MARKERS.has(w.slice(1))));
}

export function egyptianToMsa(text) {
  if (!looksEgyptian(text)) return text;
  let s = arNorm(text);
  for (const [a, b] of EG_PHRASES) s = s.replace(new RegExp(`(^|[^\\u0621-\\u064A])${arNorm(a)}(?=$|[^\\u0621-\\u064A])`, 'g'), `$1${b}`);
  s = s.replace(/[ء-ي]+/g, (w) => {
    if (EG_WORD_MAP.has(w)) return EG_WORD_MAP.get(w);
    // و / ف ön ekiyle: "وفين" -> "وأين"
    if (/^[وف]/.test(w) && EG_WORD_MAP.has(w.slice(1))) return w[0] + EG_WORD_MAP.get(w.slice(1));
    return w;
  });
  // "أريد اشتري" -> "أريد أن اشتري"
  return s.replace(/(أريد|نريد|تريد|يريد) (?!أن )(?=[اأنتي][ء-ي]{2,})/g, '$1 أن ');
}

// ---------- Cümlelere bölme ----------
export function splitSentences(text) {
  const parts = text.match(/[^.!?؟…\n]+[.!?؟…]*\s*/g);
  if (!parts) return [text];
  const out = parts.map((p) => p.trim()).filter(Boolean);
  // "Dr." gibi çok kısa parçaları sonrakine ekle
  const merged = [];
  let carry = '';
  for (const p of out) {
    if (p.replace(/[.!?؟…]/g, '').trim().length <= 2) { carry += p + ' '; continue; }
    merged.push(carry + p); carry = '';
  }
  if (carry) { if (merged.length) merged[merged.length - 1] += ' ' + carry.trim(); else merged.push(carry.trim()); }
  return merged.length ? merged : [text];
}

// ---------- Çıktı temizliği ----------
export function cleanOutput(out, src) {
  let s = (out || '').trim();
  // Altyazı verisinden kalan baştaki diyalog çizgisi
  s = s.replace(/^[-–—]\s*/, '');
  // Tek cümlelik kaynağa "- ..." diye eklenen ikinci konuşma satırını at
  const srcSentences = splitSentences(src).length;
  const dialog = s.split(/\s+[-–—]\s*(?=\S)/);
  if (dialog.length > 1 && srcSentences === 1) s = dialog[0].trim();
  // Eşi olmayan parantezleri at: "توم) وغد" -> "توم وغد"
  const open = (s.match(/\(/g) || []).length; const close = (s.match(/\)/g) || []).length;
  if (open !== close) s = s.replace(/[()]/g, '');
  // Kaynak soru ise soru işareti koru
  if (/[?؟]\s*$/.test(src) && !/[?؟]\s*$/.test(s)) s += /[؀-ۿ]/.test(s) ? '؟' : '?';
  return s.replace(/\s{2,}/g, ' ').trim();
}

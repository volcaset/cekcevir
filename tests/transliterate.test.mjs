import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arabicToTurkish, turkishToArabic } from '../www/js/engine/transliterate.js';
import { translate } from '../www/js/engine/translator.js';

test('Arapça -> Türkçe okunuş', () => {
  assert.equal(arabicToTurkish('كَيْفَ حَالُكَ؟'), 'Keyfe hâluk?');
  assert.equal(arabicToTurkish('شُكْرًا'), 'Şukran');
  assert.equal(arabicToTurkish('صَبَاحُ الْخَيْرِ'), "Sabâhu'l-hayr");
  assert.equal(arabicToTurkish('مَعَ السَّلَامَةِ'), "Me'a's-selâme");
  assert.equal(arabicToTurkish('أَيْنَ الْحَمَّامُ؟'), "Ayne'l-hammâm?");
});

test('Türkçe -> Arap harfli okunuş', () => {
  assert.equal(turkishToArabic('Nasılsın?'), 'ناسِلسِن؟');
  assert.equal(turkishToArabic('merhaba'), 'ميرهابا');
});

test('Demo sözlük iki yönde çalışır', async () => {
  assert.equal((await translate('nasılsın', 'tr', 'ar')).text, 'كَيْفَ حَالُكَ؟');
  assert.equal((await translate('كيف حالك', 'ar', 'tr')).text, 'Nasılsın?');
  assert.equal(await translate('bilinmeyen uzun bir cümle', 'tr', 'ar'), null);
});

import { detectRegion } from '../www/js/data/regions.js';
test('Konuma göre Arapça bölgesi', () => {
  assert.equal(detectRegion('ar', 'Africa/Cairo'), 'EG');
  assert.equal(detectRegion('ar', 'Asia/Riyadh'), 'SA');
  assert.equal(detectRegion('ar', 'Europe/Istanbul'), 'EG'); // bilinmeyen yer: varsayılan Mısır
});

test('Mısır lehçesi seçiliyse Mısır Arapçası', async () => {
  const r = await translate('Nasılsın?', 'tr', 'ar', { regions: { ar: 'EG' } });
  assert.equal(r.text, 'إِزَّيَّكْ؟');
  assert.equal((await translate('ازيك', 'ar', 'tr')).text, 'Nasılsın?');
  assert.equal((await translate('Nasılsın?', 'tr', 'ar', { regions: { ar: 'SA' } })).text, 'كَيْفَ حَالُكَ؟');
});

test('Harekesiz Arapça (yapay zeka çıktısı) sözlükle doğru okunur', () => {
  assert.equal(arabicToTurkish('شكرا'), 'Şukran');
  assert.equal(arabicToTurkish('كيف حالك'), 'Keyfe hâluk');
  assert.equal(arabicToTurkish('والشاي'), "Ve'ş-şây");
  assert.equal(arabicToTurkish('أين المطار'), "Ayne'l-metâr");
});

import fs from 'node:fs';
test('Tatoeba cümle seti geçerli', () => {
  const d = JSON.parse(fs.readFileSync(new URL('../www/data/tatoeba-tr-ar.json', import.meta.url)));
  assert.ok(d.count > 20000);
  assert.equal(d.license, 'CC BY 2.0 FR');
  assert.ok(d.pairs.every((p) => p.length === 2 && p[0] && p[1]));
});

test('Harekeli "vel-" ön eki', () => {
  assert.equal(arabicToTurkish('وَالنَّاسُ'), "Ve'n-nâs");
});

test('Sadece tenvinli kelime sözlükten okunur', () => {
  assert.equal(arabicToTurkish('مرحباً'), 'Merhaben');
});

import { egyptianToMsa, splitSentences, cleanOutput, buildTurkishFixer, fixTurkish } from '../www/js/engine/prep.js';
test('Mısır ağzı fasihe yaklaşır, fasih metne dokunulmaz', () => {
  assert.equal(egyptianToMsa('عامل إيه؟'), 'كيف حالك؟');
  assert.equal(egyptianToMsa('عايز أروح المطار'), 'أريد أن أذهب إلى المطار');
  assert.equal(egyptianToMsa('أين أقرب صيدلية؟'), 'أين أقرب صيدلية؟');
});
test('Cümlelere bölme ve çıktı temizliği', () => {
  assert.deepEqual(splitSentences('Merhaba. Nasılsın? Dr. Ali geldi.'), ['Merhaba.', 'Nasılsın?', 'Dr. Ali geldi.']);
  assert.equal(cleanOutput('- Çok yorgunum. - Hey.', 'أنا تعبان أوي'), 'Çok yorgunum.');
  assert.equal(cleanOutput('- Ne kadar', 'بكام؟'), 'Ne kadar?');
});
test('Türkçe karaktersiz yazım düzelir', () => {
  const f = buildTurkishFixer(['Nasılsın?', 'Teşekkür ederim.', 'Çok güzel.', 'Çok iyi.']);
  assert.equal(fixTurkish('nasilsin cok guzel', f), 'nasılsın çok güzel');
  assert.equal(fixTurkish('Tesekkur ederim', f), 'Teşekkür ederim');
});

import { PHRASES, CATEGORIES } from '../www/js/data/phrases.js';
test('Her hazır cümlenin konusu var', () => {
  assert.ok(PHRASES.length > 190);
  assert.ok(PHRASES.every((p) => CATEGORIES.some((c) => c.id === p.cat) && p.tr && p.ar));
});
test('Soru ve emir ayrımı: "Arabadan in" / "Arabadan inmem gerekiyor mu?"', async () => {
  const { translate } = await import('../www/js/engine/translator.js');
  assert.equal((await translate('اِنْزِلْ مِنْ الْعَرَبِيَّة', 'ar', 'tr')).text, 'Arabadan in');
});

test('Yazım farklılıkları aynı cümleyi bulur, ek farkı bulmaz', async () => {
  const { normalize, closeEnough } = await import('../www/js/engine/translator.js');
  assert.equal(normalize('Merhabaaa!', 'tr'), normalize('merhaba', 'tr'));
  assert.equal(normalize('Teşekkür ederim', 'tr'), normalize('tesekkur ederim', 'tr'));
  assert.equal(normalize('مدرسة', 'ar'), normalize('مدرسه', 'ar'));
  assert.ok(closeEnough(normalize('havalimanina nasil gidebilrim', 'tr'), normalize('Havalimanına nasıl gidebilirim', 'tr')));
  assert.ok(!closeEnough(normalize('dün akşam eve geldin', 'tr'), normalize('dün akşam eve geldim', 'tr')));
});

test('Zıt anlamlı ya da rakamı farklı cümle, yazım hatası sanılmaz', async () => {
  const { translate } = await import('../www/js/engine/translator.js');
  for (const s of ['Klima çalışıyor', 'Arapça biliyorum', 'Kredi kartı geçmiyor mu?', 'Bunu almıyorum']) {
    assert.equal(await translate(s, 'tr', 'ar'), null, s);
  }
  const { normalize, closeEnough } = await import('../www/js/engine/translator.js');
  assert.ok(!closeEnough(normalize('1500 lira ödedim', 'tr'), normalize('1600 lira ödedim', 'tr'), 'tr'));
  assert.ok(closeEnough(normalize('havalimanina nasil gidebilrim', 'tr'), normalize('Havalimanına nasıl gidebilirim', 'tr'), 'tr'));
});

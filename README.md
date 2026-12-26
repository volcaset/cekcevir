# ÇekÇevir — Offline AI Translator

> Şebeke çekmese de, o çevirir.

İnternet yokken bile çalışan, çeviriyi **okunuşuyla birlikte** gösteren karşılıklı konuşma tercümanı.
Tarayıcıdan açılır, "Ana ekrana ekle" ile telefona uygulama gibi kurulur.

## Nasıl çalışır
- Ekranda iki panel var: alttaki sen, üstteki karşındaki kişi (karşılıklı modda üst panel ona dönük durur).
- Sen konuştuğunda/yazdığında kendi panelinde cümlen ve **çevirinin senin alfabende okunuşu** çıkar
  (ör. "Nasılsın?" → *Keyfe hâluk?*).
- 1 saniye sonra karşı panelde çeviri **kendi alfabesiyle ve Latin harfli okunuşuyla** görünür.

## Yol haritası
1. **v0.1 – Temel uygulama (bu sürüm):** PWA, offline açılış, karşılıklı ekran, okunuş motoru, demo ifade sözlüğü, ülkeye göre bayrak ve lehçe (Mısır vb.), gerçek internet göstergesi, "Çeviriyi düzenle".
2. **v0.2 – Offline yapay zeka çevirisi:** NLLB-200 modeli (≈920 MB) parça parça, kaldığı yerden devam ederek indirilir; her cümle internetsiz çevrilir. Tatoeba'dan ~26 bin insan çevirisi cümle ve harekesiz Arapça için okunuş sözlüğü.
3. **v0.3 – Offline mikrofon:** Ses Paketi (OpenAI Whisper small, ≈250 MB, MIT) ile konuşma internetsiz yazıya dökülür; konuşma bitince kayıt kendiliğinden durur.
4. **v0.4 – Telefon paketleri:** Telefon tarayıcıları bir sekmeye sınırlı bellek verdiği için büyük model iPhone'da sekmeyi çökertiyordu. Telefonda artık küçük paketler kullanılır: Türkçe↔Arapça OPUS-MT çeviri (2×118 MB, `www/models/`, `.github/workflows/convert-models.yml` ile üretilir) ve Whisper base ses (≈80 MB). Bilgisayar tam paketlerle devam eder; paket ekranından değiştirilebilir. Model açılırken sayfa çökerse bir sonraki açılışta otomatik yüklenmez, hangi adımda kaldığı gösterilir.
5. **v0.5 – Daha güçlü çeviri:** Mısır ağzı yapay zekaya gitmeden fasih Arapçaya yaklaştırılır ("إنت منين؟" artık "Nerelisin?"), Türkçe karaktersiz yazım düzeltilir ("nasilsin" → "nasılsın"), uzun metin cümle cümle çevrilir, modelin altyazı çizgileri temizlenir, hazır cümle sözlüğü 92 yolcu cümlesine çıktı (Mısır ağzı karşılıklarıyla). Hepsi `www/js/engine/prep.js` içinde.
6. **v0.6 – Konulu hazır cümleler:** 198 cümle, 15 konu (trafik ve araç, polisin diyebilecekleri, market, ev ve kira, para ve telefon, resmi işler, sağlık, acil durum, cami…), arama kutusu ve Mısır acil numaraları (tıklayınca arar).
7. **v0.7 – Yazım esnekliği ve daha çok insan çevirisi:** Tatoeba'dan Mısır Arapçası cümleleri (1.316) ve aynı cümlenin farklı Arapça çevirileri eklendi (25.959 → 30.634 çift). Eşleştirme Türkçe karaktersiz yazımı, harf uzatmayı ("merhabaaa"), uzun cümlelerde tek harflik yazım hatasını ve Arapçada hemze/ة/ى farklarını tanır; ek farkları ("geldim/geldin") karıştırılmaz.
8. **v0.8 – Ölçülerek seçilmiş modeller:** Google FLEURS gerçek konuşma kayıtlarıyla ölçüldü (`.github/workflows/bench.yml`).
   - Ses: telefonda da Whisper small (Arapça kelime hatası %49 → %26, Türkçe %41 → %20). Kayıt süzgeçli örnekleniyor, baş/son sessizlik kesiliyor, Whisper'ın sessizlikte uydurduğu sözler ("kanala abone olun", "altyazı") ve takılmalar temizleniyor.
   - Çeviri: NLLB-200 yerine Meta M2M100 418M (MIT lisansı, ticari kullanıma uygun). FLEURS chrF: tr→ar 42.9 (NLLB 41.8, telefon OPUS 32.8), ar→tr 44.8 (NLLB 43.0, OPUS 42.4); NLLB'den ~1,8 kat hızlı, 640 MB.
   - Telefonda büyük paket belleğe sığmayıp sayfa çökerse o paket kendiliğinden hafif sürüme geçer.
9. **v0.9 – Sahada dayanıklılık:** Önce hafif paket iner, tam paket belleğe sığmazsa uygulama ona geçer. Paket parçaları sha256 ile doğrulanır. Emin olunmayan ses tanımada "Bunu mu dedin?" diye sorulur. Çeviri sırası: kullanıcının düzeltmesi, birebir cümle, yakın cümle, yapay zekâ. Acil numaralarda kaynak durumu yazar. Telefon kontrol ekranı eklendi.
10. **Supabase ve geliştirmeler:** geçmiş, yeni diller, App Store / Google Play (Capacitor).

## Klasör yapısı
```
www/                 Yayınlanan uygulama (Vercel ve Capacitor bu klasörü kullanır)
  index.html
  sw.js              Offline açılışı sağlayan service worker
  manifest.webmanifest
  css/app.css
  js/app.js          Arayüz ve konuşma akışı
  js/speech.js       Mikrofon ve sesli okuma
  js/engine/         Çeviri ve okunuş motorları
  js/data/           Diller ve demo ifadeler
tests/               Okunuş ve çeviri testleri (npm test)
vercel.json          Vercel ayarları
capacitor.config.json  İleride iOS/Android uygulaması için
```

## Geliştirme
```
npm run dev     # http://localhost:5173
npm test
```

Yayına alırken `www/sw.js` içindeki `VERSION` değerini artırın ki telefonlar yeni sürümü alsın.

## Kaynaklar ve lisanslar
- Çeviri modeli: [Meta M2M100 418M](https://huggingface.co/Xenova/m2m100_418M) — MIT. (v0.7'ye kadar NLLB-200, CC BY-NC 4.0 kullanılıyordu.)
- Telefon çeviri modeli: [Helsinki-NLP OPUS-MT tr-ar](https://huggingface.co/Helsinki-NLP/opus-mt-tr-ar) ve [ar-tr](https://huggingface.co/Helsinki-NLP/opus-mt-ar-tr) — Apache-2.0 (ticari kullanıma uygun). ONNX'e çevrilip 8-bit küçültüldü.
- Ses tanıma: [OpenAI Whisper small / base](https://huggingface.co/onnx-community/whisper-small) — MIT.
- Cümle seti: [Tatoeba](https://tatoeba.org) — CC BY 2.0 FR. `scripts/build-tatoeba.mjs` ve GitHub Actions ile üretilir.
- Çalışma motoru: Transformers.js 4.3.2 (Apache-2.0), onnxruntime-web (MIT).

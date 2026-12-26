// ÇekÇevir paketleri: çeviri yapay zekası ve ses tanıma.
// Her iş için iki paket var; hangisinin kullanılacağına duo.js karar verir:
//  - tam: Meta M2M100 418M (≈640 MB, MIT) ve Whisper small. FLEURS ölçümünde en iyi sonuç.
//  - hafif: OPUS-MT Türkçe↔Arapça (≈240 MB) ve Whisper base. Telefon tam paketi
//    belleğe sığdıramazsa ya da tam paket henüz inmediyse kullanılır.
import { LANGUAGES } from '../data/languages.js';
import { createDuo } from './duo.js';
import { LITE_TRANSLATION } from './lite-models.js';
import { egyptianToMsa, cleanOutput } from './prep.js';
export { storageInfo } from './pack.js';

const ua = navigator.userAgent || '';
export const IS_MOBILE = /iPhone|iPad|iPod|Android/.test(ua)
  || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  || !!(navigator.deviceMemory && navigator.deviceMemory <= 4);

const PROFILE_KEY = 'cc:profile';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
export const FORCE_LITE = lsGet(PROFILE_KEY) === 'lite';
export function setProfile(p) { try { localStorage.setItem(PROFILE_KEY, p); } catch (_) { /* yok say */ } }

const WHISPER_FILES = [
  'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
];
const M2M = 'Xenova/m2m100_418M';

export const ai = createDuo({
  id: 'ai',
  engine: 'm2m100-q8/tfjs-4.3.2', // model ya da motor değişirse güncelle: eski çökmeler sıfırlanır
  liteFirst: true, // önce güvence: tam paket internetsizken çökerse çeviri sürsün
  forceLite: FORCE_LITE,
  timeoutMs: 45000,
  full: {
    key: 'ai-m2m', task: 'translation', dtype: 'q8', sizeMB: 640, lowMemory: IS_MOBILE,
    title: 'Meta M2M100 418M', legal: 'M2M100 © Meta (MIT).',
    models: [{ modelId: M2M, files: [
      'config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json',
      'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
    ] }],
  },
  lite: { key: 'ai-lite', task: 'translation', dtype: 'q8', lowMemory: true, ...LITE_TRANSLATION },
});

export const asr = createDuo({
  id: 'asr',
  engine: 'whisper-small-q8/tfjs-4.3.2',
  liteFirst: false, // Whisper base iki kat hata yapıyor: yalnızca tam paket sığmazsa iner
  forceLite: FORCE_LITE,
  timeoutMs: 60000,
  full: {
    key: 'asr', task: 'automatic-speech-recognition', dtype: 'q8', sizeMB: 250, lowMemory: IS_MOBILE,
    title: 'OpenAI Whisper small',
    models: [{ modelId: 'onnx-community/whisper-small', files: WHISPER_FILES }],
  },
  lite: {
    key: 'asr-lite', task: 'automatic-speech-recognition', dtype: 'q8', sizeMB: 80, lowMemory: true,
    title: 'OpenAI Whisper base',
    models: [{ modelId: 'onnx-community/whisper-base', files: WHISPER_FILES }],
  },
});

// v0.8 işaretleri: orada tam paket çöktüyse bunu yeni günlüğe taşı
for (const [duo, bootKey] of [[ai, 'cc:boot:ai-m2m'], [asr, 'cc:boot:asr']]) {
  const auto = `cc:autoLite:${duo.id}`;
  if (lsGet(auto) === '1' || (IS_MOBILE && lsGet(bootKey))) duo.guard.record('load', 'v0.8');
  try { localStorage.removeItem(auto); localStorage.removeItem(bootKey); } catch (_) { /* yok say */ }
}

// v0.7 ve öncesinin NLLB dosyalarını (≈900 MB) yeni paket kurulunca sil
export async function removeOldModels() {
  if (!ai.usable) return;
  try {
    const cache = await caches.open('transformers-cache');
    for (const req of await cache.keys()) if (req.url.includes('/Xenova/nllb-200-distilled-600M/')) await cache.delete(req);
    localStorage.removeItem('cc:pack:ai');
    localStorage.removeItem('cc:aiInstalled');
  } catch (_) { /* yok say */ }
}

// Çeviri yapay zekası: metin -> metin, paket yoksa null
export async function translateWithAi(text, from, to) {
  if (!ai.usable) return null;
  // Model fasih Arapçayla eğitildi: Mısır ağzını önce fasihe yaklaştır
  const input = from === 'ar' ? egyptianToMsa(text) : text;
  const res = await ai.run({
    text: input,
    steps: {
      full: [{ modelId: M2M, src_lang: from, tgt_lang: to }],
      lite: LITE_TRANSLATION.routes[`${from}>${to}`],
    },
  });
  return cleanOutput(res.text, text) || null;
}

// Ses kaydını (16 kHz Float32Array) yazıya döker.
// Döner: { text, mean: ortalama güven 0..1, words: [{ text, p }] | null }
export async function transcribe(audio, langCode) {
  if (!asr.usable) throw new Error('Ses paketi hazır değil');
  const r = await asr.run({ audio, language: LANGUAGES[langCode]?.whisper || langCode });
  return { text: r.text.trim(), mean: r.mean, words: r.words };
}

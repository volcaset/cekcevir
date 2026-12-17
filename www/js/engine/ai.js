// ÇekÇevir paketleri: çeviri yapay zekası ve ses tanıma.
// İki profil var:
//  - full (varsayılan, bilgisayar ve telefon): Meta M2M100 418M (≈630 MB, MIT lisansı)
//    + Whisper small. FLEURS ölçümünde NLLB-600M'den iyi, ondan hızlı ve küçük.
//  - lite: küçük Türkçe↔Arapça OPUS-MT modelleri + Whisper base. Telefon büyük paketi
//    belleğe sığdıramayıp sekme çökerse kendiliğinden buna geçilir.
import { LANGUAGES } from '../data/languages.js';
import { createPack } from './pack.js';
import { LITE_TRANSLATION } from './lite-models.js';
import { egyptianToMsa, cleanOutput } from './prep.js';
export { storageInfo } from './pack.js';

const ua = navigator.userAgent || '';
export const IS_MOBILE = /iPhone|iPad|iPod|Android/.test(ua)
  || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  || (navigator.deviceMemory && navigator.deviceMemory <= 4);

const PROFILE_KEY = 'cc:profile';
// Telefonda büyük paket açılırken sayfa çöktüyse (pack.js bu işareti bırakır) o paket için
// hafif sürüme geç. Çeviri ve ses ayrı karar verilir: biri sığmasa da öbürü büyük kalabilir.
export let AUTO_LITE = false;
function autoLite(which, bootKey) {
  try {
    if (localStorage.getItem(`cc:autoLite:${which}`) === '1') return true;
    if (IS_MOBILE && localStorage.getItem(bootKey)) {
      localStorage.setItem(`cc:autoLite:${which}`, '1');
      localStorage.removeItem(bootKey);
      AUTO_LITE = true;
      return true;
    }
  } catch (_) { /* yok say */ }
  return false;
}
export function getProfile() {
  try { const p = localStorage.getItem(PROFILE_KEY); if (p === 'full' || p === 'lite') return p; } catch (_) { /* yok say */ }
  return 'full';
}
export function setProfile(p) {
  try {
    localStorage.setItem(PROFILE_KEY, p);
    localStorage.removeItem('cc:autoLite:ai');
    localStorage.removeItem('cc:autoLite:asr');
  } catch (_) { /* yok say */ }
}
export const PROFILE = getProfile();
export const IS_LITE = () => ai.key === 'ai-lite' || asr.key === 'asr-lite';
const AI_LITE_ON = PROFILE === 'lite' || autoLite('ai', 'cc:boot:ai-m2m');
const ASR_LITE_ON = PROFILE === 'lite' || autoLite('asr', 'cc:boot:asr');

const WHISPER_FILES = [
  'config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
];

const AI_FULL = {
  id: 'ai', key: 'ai-m2m', task: 'translation', dtype: 'q8', sizeMB: 640, kind: 'm2m',
  lowMemory: IS_MOBILE,
  title: 'Meta M2M100 418M (tam paket)',
  legal: 'M2M100 © Meta (MIT).',
  models: [{ modelId: 'Xenova/m2m100_418M', files: [
    'config.json', 'generation_config.json', 'tokenizer.json', 'tokenizer_config.json',
    'onnx/encoder_model_quantized.onnx', 'onnx/decoder_model_merged_quantized.onnx',
  ] }],
};
// Eski tam paket (v0.2–v0.7): yeni paket hazır olunca cihazdan silinir
const OLD_NLLB = 'Xenova/nllb-200-distilled-600M';
const AI_LITE = { id: 'ai', key: 'ai-lite', task: 'translation', dtype: 'q8', lowMemory: true, kind: 'route', ...LITE_TRANSLATION };

const ASR_FULL = {
  id: 'asr', key: 'asr', task: 'automatic-speech-recognition', dtype: 'q8', sizeMB: 250,
  title: 'OpenAI Whisper small (tam paket)',
  models: [{ modelId: 'onnx-community/whisper-small', files: WHISPER_FILES }],
};
const ASR_LITE = {
  id: 'asr', key: 'asr-lite', task: 'automatic-speech-recognition', dtype: 'q8', sizeMB: 80, lowMemory: true,
  title: 'OpenAI Whisper base (telefon paketi)',
  models: [{ modelId: 'onnx-community/whisper-base', files: WHISPER_FILES }],
};

// v0.2'de indirilenler için eski işaret
try { if (localStorage.getItem('cc:aiInstalled') === '1') { localStorage.setItem('cc:pack:ai', '1'); localStorage.removeItem('cc:aiInstalled'); } } catch (_) { /* yok say */ }

export const ai = createPack(AI_LITE_ON ? AI_LITE : { ...AI_FULL, lowMemory: IS_MOBILE });
// Yeni çeviri paketi hazır olunca eski NLLB dosyalarını (≈900 MB) sil
ai.on(async (p) => {
  if (p.status !== 'ready' || p.key !== 'ai-m2m') return;
  try {
    const cache = await caches.open('transformers-cache');
    for (const req of await cache.keys()) if (req.url.includes(`/${OLD_NLLB}/`)) await cache.delete(req);
    localStorage.removeItem('cc:pack:ai');
  } catch (_) { /* yok say */ }
});
// Ses: FLEURS ölçümünde Whisper small, base'in yarısı kadar hata yapıyor
// (Arapça kelime hatası %49 -> %26, Türkçe %41 -> %20). Telefonda da small kullanılır.
export const asr = createPack(ASR_LITE_ON ? ASR_LITE : { ...ASR_FULL, lowMemory: IS_MOBILE });

// translator.js için çeviri motoru
export function createAiEngine(nllbCodeOf) {
  return {
    id: 'ai',
    label: 'Yapay zeka',
    get ready() { return ai.status === 'ready' || ai.status === 'loading' || (ai.status !== 'error' && ai.isInstalled()); },
    async translate(text, from, to) {
      let steps;
      if (ai.kind === 'm2m') {
        steps = [{ modelId: ai.models[0].modelId, src_lang: from, tgt_lang: to }];
      } else {
        steps = ai.routes[`${from}>${to}`];
        if (!steps) return null;
      }
      if (ai.status !== 'ready') await ai.install();
      if (ai.status !== 'ready') return null;
      // Model fasih Arapçayla eğitildi: Mısır ağzını önce fasihe yaklaştır
      const input = from === 'ar' ? egyptianToMsa(text) : text;
      const res = await ai.run({ text: input, steps });
      const out = cleanOutput(res.text, text);
      return out ? { text: out, engine: 'ai' } : null;
    },
  };
}

// Ses kaydını (16 kHz Float32Array) yazıya döker
export async function transcribe(audio, langCode) {
  if (asr.status !== 'ready') await asr.install();
  if (asr.status !== 'ready') throw new Error(asr.error || 'Ses paketi hazır değil');
  const language = LANGUAGES[langCode]?.whisper || langCode;
  const r = await asr.run({ audio, language }, [audio.buffer]);
  return r.text;
}

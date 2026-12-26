// Ses tanıma güven puanı ve tekrar deneme akışı.
//
// Transformers.js 4.3.2 güven puanı döndürmüyor (generate içinde "TODO: scores"). Ama
// generate() özel logits_processor kabul ediyor. Collector orada her parçanın olasılığını
// okur, sonucu değiştirmez.
import { normalize, editDistance } from './matching.js';

export function createCollector() {
  const steps = [];
  return {
    steps,
    // logits: son adımın ham puanları (Float32Array)
    push(logits) {
      let id = 0;
      for (let i = 1; i < logits.length; i++) if (logits[i] > logits[id]) id = i;
      let sum = 0;
      for (let i = 0; i < logits.length; i++) sum += Math.exp(logits[i] - logits[id]);
      steps.push({ id, logprob: -Math.log(sum) });
    },
  };
}

// lib: Transformers.js modülü. Her çağrıda yeni liste üret: Whisper listeye kendi kurallarını ekliyor.
export function confidenceProcessors(lib, collector) {
  class Confidence extends lib.LogitsProcessor {
    _call(_ids, logits) { collector.push(logits.data); return logits; }
  }
  const list = new lib.LogitsProcessorList();
  list.push(new Confidence());
  return list;
}

// Parçaları sözcüklere toplar. Sözcüğün puanı en zayıf parçasıdır.
// decode: (ids) => string (özel işaretler atlanmış)
export function wordScores(steps, decode) {
  const words = [];
  let ids = [];
  let low = 0;
  const flush = () => {
    const text = decode(ids).trim();
    if (text) words.push({ text, p: Math.exp(low) });
  };
  for (const s of steps) {
    const piece = decode([s.id]);
    if (!piece) continue; // <|endoftext|> gibi özel işaret
    if (/^\s/.test(piece) && ids.length) { flush(); ids = []; low = 0; }
    ids.push(s.id);
    low = Math.min(low, s.logprob);
  }
  if (ids.length) flush();
  return words;
}

export function meanProbability(steps) {
  return steps.length ? Math.exp(steps.reduce((a, s) => a + s.logprob, 0) / steps.length) : 0;
}

// Eşikler ölçümden (Whisper small q8, FLEURS, dil başına 60 kayıt; temiz / kalabalık 10 dB / 3 dB):
//   ortalama < 0.5: temizde 0, 3 dB'de kayıtların %40'ı; bunlarda kelime hatası %84-90
//   sözcük < 0.4: işaretlenenin %65-87'si gerçekten yanlış
// Kayıtlar uzun okuma cümleleri. Kısa, gerçek konuşmada yeniden ölçülmeli.
export const DEFAULTS = { retryBelow: 0.5, askBelow: 0.7, markWordBelow: 0.4, maxWordsPerSec: 6 };

// 'accept' hemen çevir | 'ask' önce kullanıcıya göster | 'retry' tekrar söylet
export function judge({ text, mean, seconds }, limits = DEFAULTS) {
  const count = text.trim() ? text.trim().split(/\s+/).length : 0;
  if (!count || mean < limits.retryBelow) return 'retry';
  if (seconds > 0 && count / seconds > limits.maxWordsPerSec) return 'ask'; // konuşmaya sığmayacak kadar söz: uydurma olabilir
  return mean < limits.askBelow ? 'ask' : 'accept';
}

// "Bunu mu demek istedin?" için hazır cümlelerden en yakınları
export function suggest(text, phrases, lang, { limit = 2, minSimilarity = 0.6 } = {}) {
  const key = normalize(text, lang);
  const seen = new Set([key]);
  return phrases
    .map((p) => { const k = normalize(p, lang); return { p, k, sim: 1 - editDistance(key, k, 99) / Math.max(key.length, k.length, 1) }; })
    .filter((x) => x.sim >= minSimilarity && x.sim < 1)
    .sort((a, b) => b.sim - a.sim)
    .filter((x) => !seen.has(x.k) && seen.add(x.k))
    .slice(0, limit)
    .map((x) => x.p);
}

// Bir konuşmayı yazıya döker, gerekirse kullanıcıya sorar.
// record: () => { audio, seconds, heardSpeech } | null, transcribe: (audio) => { text, mean, words }
// isKnown: (text) => birebir hazır cümle mi, ask: ({ verdict, text, words, suggestions }) => metin | 'retry' | null
// Tekrar, kullanıcının dokunuşuyla başlar: iPhone mikrofonu dokunuş olmadan açmayabiliyor.
export function createSttFlow({ record, transcribe, ask, isKnown, phrases, lang, limits = DEFAULTS }) {
  return async function listenOnce() {
    for (;;) {
      const rec = await record();
      if (!rec?.heardSpeech) return null;
      const r = await transcribe(rec.audio);
      let verdict = judge({ ...r, seconds: rec.seconds }, limits);
      // Hazır bir cümleyle birebir aynıysa büyük olasılıkla doğru duyulmuştur
      if (verdict === 'ask' && await isKnown(r.text)) verdict = 'accept';
      if (verdict === 'accept') return { text: r.text, words: r.words };
      const answer = await ask({ verdict, text: r.text, words: r.words, suggestions: r.text ? suggest(r.text, phrases, lang) : [] });
      if (answer === 'retry') continue;
      return answer ? { text: answer, words: null } : null;
    }
  };
}

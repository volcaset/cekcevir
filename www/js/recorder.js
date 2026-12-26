// İnternetsiz mikrofon kaydı: sesi 16 kHz tek kanal olarak toplar,
// konuşma bitince (sessizlik) kendiliğinden durur.
const TARGET_RATE = 16000;

export function canRecord() {
  return !!(navigator.mediaDevices?.getUserMedia) && !!(window.AudioContext || window.webkitAudioContext);
}

// onLevel(0..1): ses seviyesi göstergesi için
// Döner: { stop(): Promise<Float32Array>, cancel() }
export async function startRecording({ onLevel, onAutoStop, silenceMs = 1300, maxMs = 20000 } = {}) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const Ctx = window.AudioContext || window.webkitAudioContext;
  let ctx;
  try {
    try { ctx = new Ctx({ sampleRate: TARGET_RATE }); } catch (_) { ctx = new Ctx(); }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    throw err;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const source = ctx.createMediaStreamSource(stream);
  const proc = ctx.createScriptProcessor(4096, 1, 1);
  const chunks = [];
  let heardSpeech = false;
  let lastLoud = performance.now();
  const startedAt = performance.now();
  let noiseFloor = 0.008;
  let stopped = false;
  let resolveStop;
  const done = new Promise((r) => { resolveStop = r; });

  proc.onaudioprocess = (e) => {
    if (stopped) return;
    const data = e.inputBuffer.getChannelData(0);
    chunks.push(new Float32Array(data));
    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    if (!heardSpeech) noiseFloor = noiseFloor * 0.95 + rms * 0.05;
    const threshold = Math.max(0.015, noiseFloor * 3);
    const now = performance.now();
    if (rms > threshold) { heardSpeech = true; lastLoud = now; }
    onLevel?.(Math.min(1, rms / 0.15));
    if ((heardSpeech && now - lastLoud > silenceMs) || now - startedAt > maxMs) {
      onAutoStop?.();
      finish();
    }
  };
  // Telefon çaldı ya da mikrofon elden alındı: o ana kadarki kaydı koru
  stream.getTracks().forEach((t) => { t.onended = () => finish(); });
  // Hiç ses verisi gelmiyorsa (ör. iPhone ses motorunu başlatmadı) sonsuza dek bekleme
  const watchdog = setTimeout(() => { if (!chunks.length) finish('NoAudioError'); }, 3000);
  source.connect(proc);
  proc.connect(ctx.destination);

  async function finish(error) {
    if (stopped) return done;
    stopped = true;
    clearTimeout(watchdog);
    try { proc.disconnect(); source.disconnect(); } catch (_) { /* yok say */ }
    stream.getTracks().forEach((t) => t.stop());
    const rate = ctx.sampleRate;
    try { await ctx.close(); } catch (_) { /* yok say */ }
    let len = 0;
    for (const c of chunks) len += c.length;
    const all = new Float32Array(len);
    let o = 0;
    for (const c of chunks) { all.set(c, o); o += c.length; }
    const audio16 = rate === TARGET_RATE ? all : resample(all, rate, TARGET_RATE);
    resolveStop({ audio: trimSilence(audio16, TARGET_RATE), heardSpeech, error });
    return done;
  }

  return {
    stop: () => finish(),
    cancel: () => { finish(); },
    done,
  };
}

// 48 kHz -> 16 kHz: önce alçak geçiren süzgeç (8 kHz üstünü kes), sonra örnekle.
// Süzgeçsiz örneklemede yüksek sesler konuşmanın içine karışıp (aliasing)
// ses tanımayı bozuyordu; iPhone mikrofonu hep 48 kHz verir.
function resample(input, from, to) {
  const ratio = from / to;
  const cutoff = 0.5 / ratio * 0.9; // normalize kesim frekansı
  const half = Math.ceil(ratio * 8);
  const taps = [];
  let sum = 0;
  for (let k = -half; k <= half; k++) {
    const sinc = k === 0 ? 2 * cutoff : Math.sin(2 * Math.PI * cutoff * k) / (Math.PI * k);
    const w = 0.42 + 0.5 * Math.cos(Math.PI * k / half) + 0.08 * Math.cos(2 * Math.PI * k / half); // Blackman
    taps.push(sinc * w); sum += sinc * w;
  }
  for (let k = 0; k < taps.length; k++) taps[k] /= sum;
  const out = new Float32Array(Math.floor(input.length / ratio));
  const n = input.length;
  for (let i = 0; i < out.length; i++) {
    const c = Math.round(i * ratio);
    let acc = 0;
    for (let k = -half; k <= half; k++) {
      const j = c + k;
      if (j >= 0 && j < n) acc += input[j] * taps[k + half];
    }
    out[i] = acc;
  }
  return out;
}

// Baştaki ve sondaki sessizliği kes (300 ms pay bırak). Whisper sessiz
// kısımlarda "altyazı", "kanala abone olun" gibi uydurma sözler üretiyor.
export function trimSilence(x, rate) {
  const frame = Math.round(rate * 0.02);
  const n = Math.floor(x.length / frame);
  if (n < 5) return x;
  const rms = new Float32Array(n);
  for (let f = 0; f < n; f++) {
    let s = 0;
    for (let i = f * frame; i < (f + 1) * frame; i++) s += x[i] * x[i];
    rms[f] = Math.sqrt(s / frame);
  }
  const sorted = Array.from(rms).sort((a, b) => a - b);
  const floor = sorted[Math.floor(n * 0.1)];
  const peak = sorted[Math.floor(n * 0.98)];
  const thr = Math.max(floor * 3, floor + (peak - floor) * 0.08, 0.004);
  let a = 0; while (a < n && rms[a] < thr) a++;
  let b = n - 1; while (b > a && rms[b] < thr) b--;
  if (a >= b) return x;
  const pad = Math.round(0.3 / 0.02);
  const start = Math.max(0, a - pad) * frame;
  const end = Math.min(n, b + 1 + pad) * frame;
  return x.slice(start, end);
}

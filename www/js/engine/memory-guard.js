// Bellek koruması ve cihaz teşhisi.
// v0.9 iskeleti: henüz app.js'e bağlı değil. Bağlama adımları plan belgesinde.
//
// Tarayıcı "bellek bitti" hatasını çoğu zaman vermez, sekmeyi kapatır. Bu yüzden her
// riskli adımdan önce günlüğe işaret konur; açılışta işaret duruyorsa o adım çökmüştür.
// pack.js bugün yalnızca model yüklerken işaret koyuyor. Burada çeviri/ses çalışırken de konur.

const DAY = 86400000;

// Bilinmeyen değer null kalır. iPhone Safari deviceMemory vermez; "az bellek" sayılmamalı.
export async function readDevice(nav = globalThis.navigator, win = globalThis) {
  let est = {};
  let persisted = null;
  try { est = (await nav.storage?.estimate?.()) || {}; } catch (_) { /* desteklenmiyor */ }
  try { persisted = (await nav.storage?.persisted?.()) ?? null; } catch (_) { /* desteklenmiyor */ }
  return {
    ramGB: nav.deviceMemory ?? null, // yuvarlanmış, yaklaşık değer
    cores: nav.hardwareConcurrency ?? null,
    freeMB: est.quota ? Math.round((est.quota - (est.usage || 0)) / 1e6) : null,
    persisted,
    threads: win.crossOriginIsolated === true,
    standalone: win.matchMedia?.('(display-mode: standalone)')?.matches === true || nav.standalone === true,
  };
}

// Hangi paket, hangi sırayla? Önce can yeleği (hafif), sonra tam paket.
// packs: { lite: { sizeMB, installed }, full: { sizeMB, installed } }
export function planInstall({ device, packs, blockedFull = false }) {
  const steps = [];
  const reasons = [];
  // İndirici parçaları birleştirirken dosya kısa süre iki kez yer kaplıyor
  const need = (p) => Math.ceil(p.sizeMB * 2.1);
  const fits = (p) => device.freeMB === null || device.freeMB >= need(p);

  if (!packs.lite.installed) {
    if (fits(packs.lite)) steps.push('lite');
    else reasons.push('storage-lite');
  }
  if (packs.full.installed) return { steps, reasons };
  if (blockedFull) reasons.push('crashed-before');
  else if (device.ramGB !== null && device.ramGB <= 2) reasons.push('low-ram');
  else if (device.freeMB !== null && device.freeMB < need(packs.full) + (steps.length ? packs.lite.sizeMB : 0)) reasons.push('storage-full');
  else steps.push('full');
  return { steps, reasons };
}

// store: { get(key), set(key, value), del(key) }
export function createGuard({ store, key, appVersion, now = () => Date.now(), maxRunCrashes = 2, retryAfterDays = 30 }) {
  const JOURNAL = `cc:guard:${key}:open`;
  const HISTORY = `cc:guard:${key}:history`;
  const read = (k, fallback) => { try { return JSON.parse(store.get(k)) ?? fallback; } catch (_) { return fallback; } };
  let active = null;

  const guard = {
    // Açılışta bir kez çağrılır: önceki oturum yarım kaldıysa çökme olarak kaydeder
    recover() {
      const open = read(JOURNAL, null);
      if (!open) return null;
      store.del(JOURNAL);
      const list = read(HISTORY, []);
      list.push({ ...open, crashedAt: now() });
      store.set(HISTORY, JSON.stringify(list.slice(-10)));
      return open;
    },
    // Tam paket bu cihazda kapalı mı? Yüklerken 1, çalışırken 2 çökme yeter.
    // Yeni uygulama sürümünde ya da 30 gün sonra bir kez daha denenir.
    blocked() {
      const recent = read(HISTORY, []).filter((c) => c.version === appVersion && now() - c.crashedAt < retryAfterDays * DAY);
      return recent.some((c) => c.stage === 'load') || recent.filter((c) => c.stage === 'run').length >= maxRunCrashes;
    },
    history: () => read(HISTORY, []),
    reset() { store.del(HISTORY); store.del(JOURNAL); },
    async watch(stage, fn) {
      active = { stage, version: appVersion, startedAt: now() };
      store.set(JOURNAL, JSON.stringify(active));
      try { return await fn(); } finally { active = null; store.del(JOURNAL); }
    },
    // Kullanıcı sayfayı kapattı ya da arka plana attı: bu bir çökme değil
    pause() { if (active) store.del(JOURNAL); },
    resume() { if (active) store.set(JOURNAL, JSON.stringify(active)); },
  };
  return guard;
}

export const isMemoryError = (err) => /memory|allocat|out of bounds|RangeError|belleği/i.test(String(err?.message || err));

// Tam motoru dener. Bellek hatası, zaman aşımı ya da engel varsa hafif motora geçer.
// full/lite: { ready(): boolean, run(input): Promise, release?(): void }
export function withFallback({ full, lite, guard, timeoutMs = 45000, onFallback }) {
  let demoted = guard.blocked();
  const demote = (reason) => { demoted = true; full.release?.(); onFallback?.(reason); };
  return {
    get mode() { return !demoted && full.ready() ? 'full' : lite.ready() ? 'lite' : 'none'; },
    async run(input) {
      if (!demoted && full.ready()) {
        let timer;
        try {
          return await guard.watch('run', () => Promise.race([
            full.run(input),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); }),
          ]));
        } catch (err) {
          const reason = err?.message === 'timeout' ? 'timeout' : isMemoryError(err) ? 'memory' : null;
          if (!reason) throw err;
          demote(reason);
        } finally { clearTimeout(timer); }
      }
      if (!lite.ready()) throw new Error('no-engine');
      return lite.run(input);
    },
  };
}

// 16 MB'lık bir parçayı doğrular. Bütün dosyayı belleğe almaz.
export async function verifyPart(blob, expectedHex, subtle = globalThis.crypto.subtle) {
  const hash = new Uint8Array(await subtle.digest('SHA-256', await blob.arrayBuffer()));
  return Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('') === expectedHex.toLowerCase();
}

// Teşhis ekranındaki "Hızı ölç" düğmesi. Eşikler varsayım: gerçek telefonlarda ayarlanmalı.
export async function benchmark(run, samples, { clock = () => performance.now(), slowMs = 8000 } = {}) {
  const times = [];
  for (const s of samples) { const t = clock(); await run(s); times.push(clock() - t); }
  const sorted = [...times].sort((a, b) => a - b);
  const medianMs = Math.round(sorted[Math.floor(sorted.length / 2)]);
  return { medianMs, firstMs: Math.round(times[0]), slow: medianMs > slowMs };
}

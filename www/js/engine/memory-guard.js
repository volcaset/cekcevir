// Bellek koruması ve cihaz teşhisi.
// pack.js yükleme ve çalıştırmayı bu günlükle izler, duo.js geçişe bununla karar verir.
//
// Tarayıcı "bellek bitti" hatasını çoğu zaman vermez, sekmeyi kapatır. Bu yüzden her
// riskli adımdan önce günlüğe işaret konur; açılışta işaret duruyorsa o adım çökmüştür.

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

// Hangi paket, hangi sırayla?
// packs: { lite: { sizeMB, installed }, full: { sizeMB, installed } }
// liteFirst: önce can yeleği (hafif) iner, sonra tam paket. Kapalıysa hafif yalnızca tam paket olmuyorsa iner.
export function planInstall({ device, packs, blockedFull = false, liteFirst = true }) {
  const reasons = [];
  // İndirici parçaları birleştirirken dosya kısa süre iki kez yer kaplıyor
  const need = (p) => (p.installed ? 0 : Math.ceil(p.sizeMB * 2.1));
  const fits = (mb) => device.freeMB === null || device.freeMB >= mb;

  let full = !packs.full.installed;
  if (full && blockedFull) { full = false; reasons.push('crashed-before'); }
  else if (full && device.ramGB !== null && device.ramGB <= 2) { full = false; reasons.push('low-ram'); }
  else if (full && !fits(need(packs.full) + (liteFirst && !packs.lite.installed ? packs.lite.sizeMB : 0))) { full = false; reasons.push('storage-full'); }

  const fullUsable = full || (packs.full.installed && !blockedFull);
  let lite = !packs.lite.installed && (liteFirst || !fullUsable);
  if (lite && !fits(need(packs.lite))) { lite = false; reasons.push('storage-lite'); }
  return { steps: [...(lite ? ['lite'] : []), ...(full ? ['full'] : [])], reasons };
}

// store: { get(key), set(key, value), del(key) }
// engine: model + motor sürümü. Değişirse eski çökmeler sayılmaz, tam paket yeniden denenir.
// locks: navigator.locks. İkinci sekme, birincinin süren işini çökme sanmasın diye kullanılır.
export function createGuard({ store, key, engine, locks = null, now = () => Date.now(), maxRunCrashes = 2, retryAfterDays = 30 }) {
  const JOURNAL = `cc:guard:${key}:open`;
  const HISTORY = `cc:guard:${key}:history`;
  const read = (k, fallback) => { try { return JSON.parse(store.get(k)) ?? fallback; } catch (_) { return fallback; } };
  const tab = `cc-guard-${key}-${now()}-${Math.random().toString(36).slice(2)}`;
  const open = []; // süren işler; aynı anda birden çok olabilir
  let paused = false;
  let locked = false;
  const write = () => {
    if (open.length && !paused) store.set(JOURNAL, JSON.stringify({ ...open[0], tab }));
    else if (read(JOURNAL, null)?.tab === tab) store.del(JOURNAL);
  };
  const holdLock = () => {
    if (locked || !locks) return;
    locked = true;
    locks.request(tab, () => new Promise(() => {})).catch(() => {}); // sekme kapanınca kendiliğinden bırakılır
  };

  const guard = {
    // Açılışta bir kez: önceki oturum işin ortasında kesildiyse çökme olarak kaydeder
    async recover() {
      const last = read(JOURNAL, null);
      if (!last || last.tab === tab) return null;
      if (locks && last.tab) {
        try { if ((await locks.query()).held.some((l) => l.name === last.tab)) return null; } catch (_) { /* desteklenmiyor */ }
      }
      store.del(JOURNAL);
      guard.record(last.stage, 'crash');
      return last;
    },
    record(stage, reason) {
      store.set(HISTORY, JSON.stringify([...read(HISTORY, []), { stage, reason, engine, at: now() }].slice(-10)));
    },
    // Tam paket bu cihazda kapalı mı? Açılırken 1, çalışırken 2 çökme yeter.
    blocked() {
      const recent = read(HISTORY, []).filter((c) => c.engine === engine && now() - c.at < retryAfterDays * DAY);
      return recent.some((c) => c.stage === 'load') || recent.filter((c) => c.stage === 'run').length >= maxRunCrashes;
    },
    history: () => read(HISTORY, []),
    reset() { store.del(HISTORY); },
    async watch(stage, fn) {
      const job = { stage, at: now() };
      holdLock();
      open.push(job); write();
      try { return await fn(); } finally { open.splice(open.indexOf(job), 1); write(); }
    },
    // Kullanıcı uygulamayı kapattı ya da arka plana attı: bu bir çökme değil
    pause() { paused = true; write(); },
    resume() { paused = false; write(); },
  };
  return guard;
}

// WebAssembly bellek hatası bazen yalnızca bir sayı ya da "Aborted()" olarak gelir
export const isMemoryError = (err) => /memory|allocat|out of bounds|RangeError|belleğ|aborted\(|^\d+$/i.test(String(err?.message || err));

// Tam motoru dener. Bellek hatası, zaman aşımı ya da engel varsa aynı işi hafif motorla yapar.
// full/lite: { ready(): boolean, load(): Promise, run(input): Promise, release(): void }
export function createFallback({ full, lite, guard, timeoutMs = 45000, onFallback }) {
  let demoted = false;
  const usable = () => !demoted && !guard.blocked() && full.ready();
  const demote = (reason, stage) => { demoted = true; guard.record(stage, reason); full.release(); onFallback?.(reason); };
  return {
    get mode() { return usable() ? 'full' : lite.ready() ? 'lite' : 'none'; },
    reset() { demoted = false; },
    // Kullanılacak motoru önceden belleğe açar
    async warm() {
      if (usable()) {
        try { await full.load(); return; } catch (err) {
          if (!isMemoryError(err)) throw err;
          demote('memory', 'load');
          if (!lite.ready()) throw err;
        }
      }
      if (lite.ready()) await lite.load();
    },
    async run(input) {
      if (usable()) {
        let timer;
        try {
          await full.load();
          const job = full.run(input);
          // Hafif motor yoksa bekle: yavaş sonuç, sonuçsuzluktan iyidir
          if (!lite.ready()) return await job;
          return await Promise.race([job, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), timeoutMs); })]);
        } catch (err) {
          if (err?.message === 'timeout') demote('timeout', 'run');
          else if (isMemoryError(err)) demote('memory', 'load');
          else throw err;
          if (!lite.ready()) throw err;
        } finally { clearTimeout(timer); }
      }
      if (!lite.ready()) throw new Error('no-engine');
      await lite.load();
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

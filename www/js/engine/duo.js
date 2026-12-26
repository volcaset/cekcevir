// Bir iş için iki paket: tam (iyi) ve hafif (güvence). Arayüz yalnızca bunu görür.
import { createPack, explainDownloadError } from './pack.js';
import { createFallback, createGuard, planInstall, readDevice } from './memory-guard.js';

const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* yok say */ } },
  del: (k) => { try { localStorage.removeItem(k); } catch (_) { /* yok say */ } },
};

const REASON_TEXT = {
  'low-ram': 'Bu cihazın belleği tam pakete yetmiyor, hafif paket kullanılacak.',
  'crashed-before': 'Tam paket bu cihazda daha önce belleğe sığmadı.',
  'storage-full': 'Tam paket için boş alan yetmiyor, hafif paket kullanılacak.',
  'storage-lite': 'Paket için boş alan yetmiyor. Biraz yer açıp tekrar dene.',
};

// forceLite: kullanıcı hafif paketleri elle seçti
export function createDuo({ id, engine, full: fullCfg, lite: liteCfg, liteFirst, forceLite, timeoutMs }) {
  const guard = createGuard({ store, key: id, engine, locks: navigator.locks });
  const full = createPack(fullCfg, guard);
  // Hafif paketin geri düşeceği yer yok: günlük tutulmaz
  const lite = createPack(liteCfg, { watch: (_stage, fn) => fn() });
  const packs = { full, lite };
  const listeners = new Set();
  let installing = null;

  const duo = {
    id, guard, packs, liteFirst,
    job: null, // { which, step, steps, status: 'downloading' | 'loading', loaded, total }
    error: '',
    note: '', // hafif pakete neden geçildiği
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get mode() { return fallback.mode; },
    get active() { return packs[duo.mode] || null; },
    get status() {
      if (duo.job) return duo.job.status;
      if (duo.error) return 'error';
      return duo.mode === 'none' ? 'none' : duo.active.loaded ? 'ready' : 'installed';
    },
    get usable() { return duo.mode !== 'none'; },
    // Tam paket var ama güvencesi yok: internet varken önerilir
    get missingBackup() { return liteFirst && !forceLite && full.isInstalled() && !lite.isInstalled(); },
    get canUpgrade() { return !forceLite && !guard.blocked() && lite.isInstalled() && !full.isInstalled(); },
    recover, warmUp, install, uninstall, retryFull, run, partialMB,
  };
  const emit = () => { for (const fn of listeners) { try { fn(duo); } catch (err) { console.warn('[ÇekÇevir]', err); } } };

  // msg.steps paketlere göre ayrılmış olabilir: { full: [...], lite: [...] }
  const adapt = (which, allowed) => ({
    ready: () => allowed() && packs[which].isInstalled(),
    load: () => packs[which].load(),
    run: (msg) => packs[which].run(msg.steps ? { ...msg, steps: msg.steps[which] } : msg),
    release: () => packs[which].release(),
  });
  const fallback = createFallback({
    full: adapt('full', () => !forceLite),
    lite: adapt('lite', () => true),
    guard, timeoutMs,
    onFallback: (reason) => {
      duo.note = reason === 'timeout' ? 'Tam paket bu cihazda çok yavaş kaldı.' : 'Bu cihazın belleği tam pakete yetmedi.';
      for (const fn of listeners) fn(duo, { fellBack: reason });
    },
  });

  // Açılışta önce recover(): önceki çökmeyi kaydeder, eksik dosyalı paketi kurulu saymaz
  async function recover() {
    const crash = await guard.recover();
    if (guard.blocked() && !forceLite) duo.note = REASON_TEXT['crashed-before'];
    for (const p of [full, lite]) if (p.isInstalled() && !(await p.verifyCache())) store.del(`cc:pack:${p.key}`);
    emit();
    return crash;
  }

  // Sonra warmUp(): kullanılacak paketi belleğe açar
  async function warmUp() {
    if (!duo.usable || installing) return;
    duo.job = { which: duo.mode, status: 'loading', step: 1, steps: 1 };
    emit();
    try { await fallback.warm(); } catch (err) { console.warn('[ÇekÇevir] paket açılamadı', id, err); }
    if (!installing) duo.job = null;
    emit();
  }

  function install() {
    if (!installing) installing = doInstall().finally(() => { installing = null; duo.job = null; emit(); });
    return installing;
  }

  async function doInstall() {
    duo.error = '';
    const plan = planInstall({
      device: await readDevice(),
      packs: { full: { sizeMB: full.sizeMB, installed: full.isInstalled() }, lite: { sizeMB: lite.sizeMB, installed: lite.isInstalled() } },
      blockedFull: forceLite || guard.blocked(),
      liteFirst,
    });
    const why = plan.reasons.find((r) => r !== 'crashed-before' || !forceLite);
    duo.note = why ? REASON_TEXT[why] : '';
    if (!plan.steps.length && !duo.usable) { duo.error = duo.note || REASON_TEXT['storage-lite']; return; }
    for (const [i, which] of plan.steps.entries()) {
      duo.job = { which, step: i + 1, steps: plan.steps.length, status: 'downloading', loaded: 0, total: 0 };
      emit();
      try {
        await packs[which].download((p) => { Object.assign(duo.job, p); emit(); });
      } catch (err) {
        duo.error = explainDownloadError(err);
        return;
      }
      emit();
    }
    duo.job = { which: duo.mode, status: 'loading', step: 1, steps: 1 };
    emit();
    try {
      await fallback.warm();
      if (duo.mode === 'full') lite.release(); // iki model aynı anda bellekte durmasın
    } catch (err) {
      duo.error = String(err?.message || err);
    }
  }

  async function run(msg) {
    const res = await fallback.run(msg);
    emit();
    return res;
  }

  // Kullanıcı "tam paketi yeniden dene" dedi
  function retryFull() { guard.reset(); fallback.reset(); duo.note = ''; emit(); }

  async function uninstall() {
    await full.uninstall();
    await lite.uninstall();
    retryFull();
    duo.error = '';
    emit();
  }

  async function partialMB() { return (await full.partialMB()) + (await lite.partialMB()); }

  const pause = () => { guard.pause(); };
  const resume = () => { guard.resume(); };
  addEventListener('pagehide', pause);
  addEventListener('pageshow', resume);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : resume()));

  return duo;
}

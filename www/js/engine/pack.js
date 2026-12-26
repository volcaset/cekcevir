// Tek bir model paketi: indirme, kalıcı saklama, belleğe açma ve çalıştırma.
// Hangi paketin ne zaman kullanılacağına duo.js karar verir.
// Bir paket birden fazla modelden oluşabilir (ör. hafif çeviri: her yön için bir model).
import { downloadModel, listSizes, clearPartial, partialBytes, verifyInstalled } from './downloader.js';

const CACHE_NAME = 'transformers-cache';

export async function storageInfo() {
  try {
    const est = await navigator.storage?.estimate?.();
    const persisted = await navigator.storage?.persisted?.();
    return { quota: est?.quota || 0, usage: est?.usage || 0, persisted: !!persisted };
  } catch (_) { return { quota: 0, usage: 0, persisted: false }; }
}

const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) { /* yok say */ } };
const lsDel = (k) => { try { localStorage.removeItem(k); } catch (_) { /* yok say */ } };

export function explainDownloadError(err) {
  const msg = String(err?.message || '');
  if (!navigator.onLine || /fetch|network|load failed|abort/i.test(msg)) return 'İnternet bağlantısı koptu veya çok yavaş. Bağlanınca tekrar dene; tamamlanan parçalar silinmez.';
  if (/quota|space|storage/i.test(msg)) return 'Cihazda yeterli boş alan yok. Biraz yer açıp tekrar dene.';
  return msg || 'İndirme başarısız';
}

// cfg: { key, task, dtype, sizeMB, models: [{ modelId, files, base? }], lowMemory }
// guard: memory-guard.js günlüğü; model açılırken ve çalışırken sekme çökerse iz bırakır
export function createPack(cfg, guard) {
  const READY_FLAG = `cc:pack:${cfg.key}`;
  let worker = null;
  let seq = 0;
  let loading = null;
  let downloading = null;
  const pending = new Map();
  const workerCfg = { task: cfg.task, dtype: cfg.dtype, lowMemory: !!cfg.lowMemory, models: cfg.models.map((m) => m.modelId) };

  const pack = { ...cfg, loaded: false, threads: 1, isInstalled, verifyCache, download, load, run, release, uninstall, verify, partialMB };

  function failAll(message) {
    for (const job of pending.values()) job.reject(new Error(message));
    pending.clear();
  }

  function getWorker() {
    if (worker) return worker;
    const w = new Worker(new URL('./pack.worker.js', import.meta.url), { type: 'module' });
    worker = w;
    w.onmessage = ({ data }) => {
      if (data.type === 'fatal') { failAll(data.message); return; }
      const job = pending.get(data.id);
      if (!job) return;
      pending.delete(data.id);
      if (data.type === 'error') job.reject(new Error(data.message));
      else job.resolve(data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      // Safari bu olayda çoğu zaman ayrıntı vermez; en olası sebep bellek
      const detail = e.message
        ? `${e.message}${e.filename ? ' (' + e.filename.split('/').pop() + ':' + e.lineno + ')' : ''}`
        : 'Yapay zeka motoru başlatılamadı. Cihazın belleği yetmemiş olabilir.';
      if (worker === w) release(detail);
    };
    return worker;
  }

  function call(msg) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      getWorker().postMessage({ id, cfg: workerCfg, ...msg });
    });
  }

  function isInstalled() { return lsGet(READY_FLAG) === '1'; }

  async function verifyCache() {
    try {
      const cache = await caches.open(CACHE_NAME);
      const urls = new Set((await cache.keys()).map((r) => r.url));
      return cfg.models.every((m) => m.files.every((f) => urls.has(`https://huggingface.co/${m.modelId}/resolve/main/${f}`)));
    } catch (_) { return false; }
  }

  // Bütün dosyaları cihaza indirir; belleğe açmaz
  function download(onProgress) {
    if (!downloading) {
      downloading = (async () => {
        try { await navigator.storage?.persist?.(); } catch (_) { /* izin verilmeyebilir */ }
        if (!(await verifyCache())) {
          // Toplam boyutu baştan bil ki ilerleme çubuğu zıplamasın
          const totals = [];
          for (const m of cfg.models) {
            const sizes = await listSizes(m.modelId, m.files, m.base);
            totals.push(m.files.reduce((a, f) => a + (sizes[f] || 0), 0));
          }
          const total = totals.reduce((a, b) => a + b, 0);
          let before = 0;
          for (const [i, m] of cfg.models.entries()) {
            await downloadModel({
              modelId: m.modelId, files: m.files, base: m.base, cacheName: CACHE_NAME,
              onProgress: (p) => onProgress?.({ loaded: before + p.loaded, total }),
            });
            before += totals[i];
          }
        }
        lsSet(READY_FLAG, '1');
      })().finally(() => { downloading = null; });
    }
    return downloading;
  }

  // Belleğe açar. Sekme burada çökerse guard bir sonraki açılışta bunu bilir.
  function load() {
    if (!loading) {
      loading = guard.watch('load', () => call({ type: 'load' }))
        .then((res) => { pack.loaded = true; pack.threads = res.threads || 1; })
        .catch((err) => { loading = null; throw err; });
    }
    return loading;
  }

  async function run(msg) {
    await load();
    return guard.watch('run', () => call({ type: 'run', ...msg }));
  }

  // Belleği geri ver; dosyalar cihazda kalır
  function release(reason = 'Paket kapatıldı') {
    try { worker?.terminate(); } catch (_) { /* yok say */ }
    worker = null;
    loading = null;
    pack.loaded = false;
    failAll(reason);
  }

  async function verify(onProgress) {
    const bad = [];
    let unknown = 0;
    for (const m of cfg.models) {
      const r = await verifyInstalled({ modelId: m.modelId, files: m.files, cacheName: CACHE_NAME, onProgress });
      bad.push(...r.bad);
      unknown += r.unknown;
    }
    if (bad.length) { release(); lsDel(READY_FLAG); }
    return { bad, unknown };
  }

  async function partialMB() {
    let b = 0;
    for (const m of cfg.models) b += await partialBytes(m.modelId);
    return Math.round(b / 1e6);
  }

  async function uninstall() {
    release();
    try {
      const cache = await caches.open(CACHE_NAME);
      for (const req of await cache.keys()) {
        if (cfg.models.some((m) => req.url.includes(`/${m.modelId}/`))) await cache.delete(req);
      }
    } catch (_) { /* yok say */ }
    lsDel(READY_FLAG);
    for (const m of cfg.models) await clearPartial(m.modelId);
  }

  return pack;
}

// "Telefonumu kontrol et" bölümü. Bilgiler cihazda kalır; kullanıcı isterse raporu kopyalar.
import { readDevice, benchmark } from './engine/memory-guard.js';
import { translateWithAi } from './engine/ai.js';

const SAMPLES = ['Yarın sabah otogara gitmek istiyorum.', 'Bu ilacı günde kaç kez almalıyım?', 'Arabam bozuldu, bana yardım eder misiniz?'];
const STAGE = { load: 'model açılırken', run: 'çalışırken' };
const REASON = { crash: 'uygulama kapandı', memory: 'bellek yetmedi', timeout: 'çok yavaş kaldı', 'v0.8': 'v0.8 sürümünde kapandı' };
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const yesNo = (v) => (v === null ? 'bilinmiyor' : v ? 'evet' : 'hayır');

export function buildDiagnostics(root, { version, packs, regions, toast }) {
  const list = el('dl', 'diag-list');
  const button = (text, cls = 'link-btn') => { const b = el('button', cls, text); b.type = 'button'; return b; };
  const check = button('Telefonumu kontrol et', 'primary-btn small');
  const speed = button('Hızı ölç');
  const verify = button('Paketleri doğrula');
  const copy = button('Raporu kopyala');
  const more = el('div', 'ai-actions');
  more.hidden = true;
  more.append(speed, verify, copy);
  root.append(el('h3', null, '🩺 Telefon kontrolü'), el('p', 'pack-desc', 'Paketlerin bu telefonda çalışıp çalışmadığını gösterir. Bilgiler telefonunda kalır, hiçbir yere gönderilmez.'), check, list, more);

  const extra = {}; // hız ve doğrulama sonuçları
  let rows = [];

  async function refresh() {
    const d = await readDevice();
    rows = [
      ['Sürüm', version],
      ['Bellek', d.ramGB === null ? 'telefon bildirmiyor' : `yaklaşık ${d.ramGB} GB`],
      ['Boş alan', d.freeMB === null ? 'bilinmiyor' : `${(d.freeMB / 1000).toFixed(1)} GB`],
      ['Kalıcı saklama', yesNo(d.persisted)],
      ['Ana ekrandan açıldı', yesNo(d.standalone)],
      ['İşlemci', `${d.cores ?? '?'} çekirdek${d.threads ? '' : ', tek çekirdek kullanılıyor'}`],
    ];
    for (const [id, name] of [['ai', 'Çeviri'], ['asr', 'Ses']]) {
      const duo = packs[id];
      const have = [duo.packs.full.isInstalled() && 'tam', duo.packs.lite.isInstalled() && 'hafif'].filter(Boolean).join(' + ') || 'yok';
      rows.push([`${name} paketi`, `${have}; kullanılan: ${{ full: 'tam', lite: 'hafif', none: 'yok' }[duo.mode]}`]);
      for (const c of duo.guard.history()) rows.push([`${name} sorunu`, `${new Date(c.at).toLocaleString('tr-TR')}: ${STAGE[c.stage]} ${REASON[c.reason] || c.reason}`]);
    }
    if (extra.speed) rows.push(['Çeviri hızı', extra.speed]);
    if (extra.verify) rows.push(['Doğrulama', extra.verify]);
    list.replaceChildren(...rows.flatMap(([k, v]) => [el('dt', null, k), el('dd', null, v)]));
    more.hidden = false;
    speed.hidden = !packs.ai.usable;
    verify.hidden = !Object.values(packs).some((p) => p.packs.full.isInstalled() || p.packs.lite.isInstalled());
  }

  const busy = (btn, label, fn) => btn.addEventListener('click', async () => {
    const text = btn.textContent;
    btn.disabled = true; btn.textContent = label;
    try { await fn(); } catch (err) { toast('Olmadı: ' + (err?.message || err)); } finally { btn.disabled = false; btn.textContent = text; }
    await refresh();
  });

  busy(check, 'Kontrol ediliyor…', refresh);
  busy(speed, 'Ölçülüyor…', async () => {
    const before = packs.ai.mode;
    const r = await benchmark((s) => translateWithAi(s, 'tr', 'ar'), SAMPLES);
    const used = packs.ai.mode === before ? { full: 'tam', lite: 'hafif' }[before] : 'tamdan hafife geçildi';
    extra.speed = `cümle başına ${(r.medianMs / 1000).toFixed(1)} sn (${used} paket)${r.slow ? '. Yavaş: hafif paketi seçebilirsin' : ''}`;
  });
  busy(verify, 'Doğrulanıyor…', async () => {
    const bad = [];
    let unknown = 0;
    for (const duo of Object.values(packs)) {
      for (const p of Object.values(duo.packs)) {
        if (!p.isInstalled()) continue;
        const r = await p.verify();
        bad.push(...r.bad);
        unknown += r.unknown;
      }
    }
    extra.verify = bad.length ? `${bad.length} bozuk dosya silindi. İnternet varken yeniden indir.` : unknown ? `${unknown} dosya için özet yok` : 'bütün dosyalar sağlam';
  });
  copy.addEventListener('click', async () => {
    await refresh();
    const text = ['ÇekÇevir teşhis raporu', ...rows.map(([k, v]) => `${k}: ${v}`), `Ülke: ${regions().ar}`, `Tarayıcı: ${navigator.userAgent}`].join('\n');
    try { await navigator.clipboard.writeText(text); toast('Rapor kopyalandı.'); } catch (_) { toast('Kopyalanamadı. Ekran görüntüsü alabilirsin.'); }
  });
}

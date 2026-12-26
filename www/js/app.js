// ÇekÇevir ana uygulama
import { LANGUAGES, DEFAULT_PAIR } from './data/languages.js';
import { REGIONS, detectRegion, regionInfo } from './data/regions.js';
import { translate, examplePhrases, normalize, setAiEngine, isKnownSentence } from './engine/translator.js';
import { CATEGORIES, EMERGENCY, EMERGENCY_STALE_DAYS } from './data/phrases.js';
import { saveCorrection } from './engine/corrections.js';
import { ai, asr, translateWithAi, transcribe, storageInfo, setProfile, removeOldModels, FORCE_LITE } from './engine/ai.js';
import { createSttFlow, DEFAULTS as STT_LIMITS } from './engine/stt-confidence.js';
import { buildDiagnostics } from './diagnostics.js';
import { canRecord, startRecording } from './recorder.js';
import { readingFor } from './engine/transliterate.js';
import { canListen, listen, stopListening, canSpeak, speak } from './speech.js';

const APP_VERSION = '0.9.0';
setAiEngine(translateWithAi);
const DELIVERY_DELAY_MS = 1000; // karşı tarafa aktarım gecikmesi

// ---------- Ayarlar (cihazda saklanır) ----------
const store = {
  get(key, fallback) { try { const v = localStorage.getItem('cc:' + key); return v === null ? fallback : JSON.parse(v); } catch (_) { return fallback; } },
  set(key, value) { try { localStorage.setItem('cc:' + key, JSON.stringify(value)); } catch (_) { /* yok say */ } },
};

const state = {
  // a: alttaki (telefonu tutan) kişi, b: üstteki (karşıdaki) kişi
  langs: { a: store.get('langA', DEFAULT_PAIR[0]), b: store.get('langB', DEFAULT_PAIR[1]) },
  faceToFace: store.get('faceToFace', true),
  // Ülke/lehçe: kullanıcı elle seçmediyse cihazın konumuna (saat dilimi) göre otomatik
  regions: store.get('regions', {}),
  listeningSide: null,
};
if (!LANGUAGES[state.langs.a]) state.langs.a = DEFAULT_PAIR[0];
if (!LANGUAGES[state.langs.b]) state.langs.b = DEFAULT_PAIR[1];

function regionOf(langCode) {
  return state.regions[langCode] || detectRegion(langCode);
}
function flagOf(langCode) {
  return regionInfo(langCode, regionOf(langCode))?.flag || LANGUAGES[langCode].flag;
}
function speechCode(langCode) {
  return regionInfo(langCode, regionOf(langCode))?.speech || LANGUAGES[langCode].speech;
}

const $ = (sel, root = document) => root.querySelector(sel);
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const other = (side) => (side === 'a' ? 'b' : 'a');
const panes = { a: $('#pane-a'), b: $('#pane-b') };

// ---------- Panelleri kur ----------
function buildPane(side) {
  const pane = panes[side];
  pane.innerHTML = '';
  const head = el('div', 'pane-head');
  const select = el('select', 'lang-select');
  select.setAttribute('aria-label', 'Dil seç');
  for (const lang of Object.values(LANGUAGES)) {
    const opt = el('option', null, `${flagOf(lang.code)} ${lang.native}`);
    opt.value = lang.code;
    select.append(opt);
  }
  select.value = state.langs[side];
  select.addEventListener('change', () => setLang(side, select.value));

  const phraseBtn = el('button', 'icon-btn', '💬');
  phraseBtn.title = 'Örnek cümleler';
  phraseBtn.setAttribute('aria-label', 'Örnek cümleler');
  phraseBtn.addEventListener('click', () => openPhrases(side));
  const left = el('div', 'head-left');
  left.append(select);
  const regions = REGIONS[state.langs[side]];
  if (regions && Object.keys(regions.list).length > 1) {
    const rsel = el('select', 'region-select');
    rsel.setAttribute('aria-label', 'Ülke / lehçe');
    rsel.title = 'Ülke / lehçe (konumuna göre otomatik seçildi)';
    for (const [code, info] of Object.entries(regions.list)) {
      const o = el('option', null, `${info.flag} ${info.name}`);
      o.value = code;
      rsel.append(o);
    }
    rsel.value = regionOf(state.langs[side]);
    rsel.addEventListener('change', () => {
      state.regions[state.langs[side]] = rsel.value;
      store.set('regions', state.regions);
      buildPane('a'); buildPane('b');
    });
    left.append(rsel);
  }
  head.append(left, phraseBtn);

  const feed = el('div', 'feed');
  feed.setAttribute('aria-live', 'polite');
  const hint = el('p', 'feed-hint');
  hint.textContent = hintText(side);
  feed.append(hint);

  const form = el('form', 'composer');
  const input = el('textarea', 'composer-input');
  input.rows = 1;
  input.placeholder = placeholderText(side);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  input.addEventListener('input', () => autoGrow(input));
  const mic = el('button', 'mic-btn');
  mic.type = 'button';
  mic.setAttribute('aria-label', 'Konuş');
  mic.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 12h-2Z"/></svg>';
  mic.addEventListener('click', () => toggleMic(side));
  const send = el('button', 'send-btn');
  send.type = 'submit';
  send.setAttribute('aria-label', 'Çevir');
  send.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 20.5 21 12 3 3.5v6.6l12 1.9-12 1.9v6.6Z"/></svg>';
  form.append(input, mic, send);
  form.addEventListener('submit', (e) => { e.preventDefault(); const t = input.value.trim(); if (t) { input.value = ''; autoGrow(input); handleUtterance(side, t); } });

  pane.append(head, feed, form);
  applyLangAttrs(side);
}

function hintText(side) {
  const l = LANGUAGES[state.langs[side]];
  return l.code === 'ar' ? 'اضغط على الميكروفون وتكلّم، أو اكتب هنا' : `${l.name} konuşmak için mikrofona dokun veya yaz`;
}
function placeholderText(side) {
  return LANGUAGES[state.langs[side]].code === 'ar' ? 'اكتب هنا…' : 'Buraya yaz…';
}
function applyLangAttrs(side) {
  const l = LANGUAGES[state.langs[side]];
  const pane = panes[side];
  pane.dataset.lang = l.code;
  const input = $('.composer-input', pane);
  input.dir = l.dir; input.lang = l.code;
}
function autoGrow(t) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 120) + 'px'; }

function setLang(side, code) {
  if (code === state.langs[other(side)]) state.langs[other(side)] = state.langs[side]; // aynı dil seçilirse yer değiştir
  state.langs[side] = code;
  store.set('langA', state.langs.a); store.set('langB', state.langs.b);
  buildPane('a'); buildPane('b');
}

function swapLangs() {
  [state.langs.a, state.langs.b] = [state.langs.b, state.langs.a];
  store.set('langA', state.langs.a); store.set('langB', state.langs.b);
  buildPane('a'); buildPane('b');
}

// ---------- Konuşma akışı ----------
// weak: ses tanımanın emin olmadığı sözcükler (altı çizilir); literal: yakın eşleşme arama
async function handleUtterance(side, text, { weak = null, literal = false } = {}) {
  const startedAt = performance.now();
  const from = state.langs[side];
  const to = state.langs[other(side)];
  const speakerFeed = $('.feed', panes[side]);
  const listenerFeed = $('.feed', panes[other(side)]);
  clearHint(speakerFeed);

  // Çeviri sürerken konuşanın ekranında "çevriliyor" balonu
  const thinking = addBubble(speakerFeed, buildThinkingBubble(text, from));
  let res = null;
  try {
    res = await translate(text, from, to, { literal, regions: { [from]: regionOf(from), [to]: regionOf(to) } });
  } catch (err) {
    console.warn('[ÇekÇevir] çeviri hatası', err);
  }

  if (!res) {
    thinking.replaceWith(buildMissBubble(text, from));
    speakerFeed.scrollTop = speakerFeed.scrollHeight;
    return;
  }

  // 1) Konuşanın ekranı: kendi cümlesi + çevirinin kendi alfabesindeki okunuşu
  const said = buildSaidBubble(text, from, res.text, to, res.engine, { weak, side, res });
  thinking.replaceWith(said);
  speakerFeed.scrollTop = speakerFeed.scrollHeight;

  // 2) 1 sn sonra karşı tarafın ekranı: orijinal alfabe + Latin okunuş
  clearHint(listenerFeed);
  const pending = addBubble(listenerFeed, buildPendingBubble());
  setTimeout(() => {
    const heard = buildHeardBubble(res.text, to, res.source || text, from);
    pending.replaceWith(heard);
    said._heard = heard;
    listenerFeed.scrollTop = listenerFeed.scrollHeight;
  }, Math.max(0, DELIVERY_DELAY_MS - (performance.now() - startedAt))); // yapay zeka zaten sürdüyse ayrıca bekletme
}

function clearHint(feed) { const h = $('.feed-hint', feed); if (h) h.remove(); }
function addBubble(feed, node) { feed.append(node); feed.scrollTop = feed.scrollHeight; return node; }

function speakBtn(text, langCode, label) {
  const b = el('button', 'speak-btn', '🔊');
  b.type = 'button';
  b.title = label; b.setAttribute('aria-label', label);
  if (!canSpeak()) b.hidden = true;
  b.addEventListener('click', () => speak(text, speechCode(langCode)));
  return b;
}

function textLine(cls, text, langCode) {
  const p = el('p', cls, text);
  const l = LANGUAGES[langCode];
  p.lang = l.code; p.dir = l.dir;
  return p;
}

function buildSaidBubble(original, fromLang, translated, toLang, engine, { weak = null, side, res } = {}) {
  const b = el('div', 'bubble said');
  b.append(markWeak(textLine('b-main', original, fromLang), weak));
  const notes = LANGUAGES[fromLang].code === 'ar';
  if (weak?.length) b.append(textLine('b-note', notes ? 'الكلمات التي تحتها خط قد تكون غير دقيقة.' : 'Altı çizili sözcükler yanlış duyulmuş olabilir.', fromLang));
  if (res?.match === 'fuzzy' || res?.match === 'folded') {
    // Hazır bir cümleyle eşleştirildi ama yazım aynı değil: neyin çevrildiğini göster
    const box = el('div', 'b-understood');
    box.append(textLine('b-note', (notes ? 'فهمتها هكذا: ' : 'Şöyle anladım: ') + res.source, fromLang));
    const redo = el('button', 'edit-btn', notes ? 'ترجم ما كتبته' : 'Yazdığımı çevir');
    redo.type = 'button';
    redo.addEventListener('click', () => {
      b._heard?.remove(); b.remove();
      handleUtterance(side, original, { literal: true });
    });
    box.append(redo);
    b.append(box);
  }
  b._ctx = { original, fromLang, toLang };
  const reading = readingFor(translated, toLang, fromLang);
  const box = el('div', 'b-reading');
  const label = el('span', 'b-label', fromLang === 'ar' ? 'كيف تنطقها:' : `${LANGUAGES[toLang].name} okunuşu:`);
  const row = el('div', 'b-row');
  row.append(textLine('b-read', reading || translated, fromLang), speakBtn(translated, toLang, 'Çeviriyi dinle'));
  box.append(label, row);
  if (reading) box.append(textLine('b-script', translated, toLang));
  b.append(box);
  const foot = el('div', 'b-foot');
  if (engine === 'user') foot.append(el('span', 'b-badge', fromLang === 'ar' ? '✓ تصحيحك' : '✓ Senin düzeltmen'));
  const edit = el('button', 'edit-btn', fromLang === 'ar' ? '✏️ تعديل الترجمة' : '✏️ Çeviriyi düzenle');
  edit.type = 'button';
  edit.addEventListener('click', () => openEditor(b, translated));
  foot.append(edit);
  b.append(foot);
  return b;
}

// ---------- Çeviriyi düzenle ----------
const editor = $('#edit-sheet');
let editing = null;
function openEditor(bubble, current) {
  editing = bubble;
  const { original, fromLang, toLang } = bubble._ctx;
  $('.edit-source', editor).textContent = original;
  $('.edit-source', editor).lang = fromLang; $('.edit-source', editor).dir = LANGUAGES[fromLang].dir;
  const ta = $('.edit-input', editor);
  ta.value = current; ta.lang = toLang; ta.dir = LANGUAGES[toLang].dir;
  $('.edit-lang', editor).textContent = `${flagOf(toLang)} ${LANGUAGES[toLang].name} çevirisi:`;
  editor.classList.toggle('flipped', bubble.closest('#pane-b') && state.faceToFace && !isWide());
  editor.showModal();
  ta.focus();
}
$('.sheet-close', editor).addEventListener('click', () => editor.close());
$('.edit-form', editor).addEventListener('submit', (e) => {
  e.preventDefault();
  if (!editing) return;
  const fixed = $('.edit-input', editor).value.trim();
  if (!fixed) return;
  const { original, fromLang, toLang } = editing._ctx;
  const saved = saveCorrection(original, fromLang, toLang, fixed, regionOf('ar'));
  const fresh = buildSaidBubble(original, fromLang, fixed, toLang, 'user');
  if (editing._heard) {
    const heard = buildHeardBubble(fixed, toLang, original, fromLang);
    editing._heard.replaceWith(heard);
    fresh._heard = heard;
  }
  editing.replaceWith(fresh);
  editing = null;
  editor.close();
  toast(saved ? 'Düzeltme kaydedildi. Bu cümle artık hep böyle çevrilecek.' : 'Düzeltme bu cihaza kaydedilemedi: tarayıcı saklamaya izin vermiyor.');
});

// Karşı tarafın ekranı: çeviri kendi dilinde + konuşanın asıl cümlesinin
// karşı tarafın alfabesiyle okunuşu (o da konuşanın dilini öğrensin).
function buildHeardBubble(translated, toLang, original, fromLang) {
  const b = el('div', 'bubble heard');
  b.append(textLine('b-main', translated, toLang));
  if (original) {
    const reading = readingFor(original, fromLang, toLang);
    const box = el('div', 'b-reading');
    const label = el('span', 'b-label', toLang === 'ar' ? `كيف تُنطق بال${fromLang === 'tr' ? 'تركية' : LANGUAGES[fromLang].native}:` : `${LANGUAGES[fromLang].name} okunuşu:`);
    label.dir = LANGUAGES[toLang].dir;
    const row = el('div', 'b-row');
    row.append(textLine('b-read', reading || original, toLang), speakBtn(original, fromLang, 'Aslını dinle'));
    box.append(label, row);
    if (reading) box.append(textLine('b-script', original, fromLang));
    b.append(box);
  }
  return b;
}

// Emin olunmayan sözcüklerin altını çizer
function markWeak(line, weak) {
  if (!weak?.length) return line;
  const rest = [...weak];
  const words = line.textContent.split(/(\s+)/);
  line.textContent = '';
  for (const w of words) {
    const i = rest.indexOf(w);
    if (i >= 0) { rest.splice(i, 1); line.append(el('span', 'weak', w)); } else line.append(w);
  }
  return line;
}

function buildPendingBubble() {
  const b = el('div', 'bubble heard pending');
  b.append(el('span', 'dot'), el('span', 'dot'), el('span', 'dot'));
  b.setAttribute('aria-label', 'Çevriliyor');
  return b;
}

function buildThinkingBubble(text, lang) {
  const b = el('div', 'bubble said thinking');
  b.append(textLine('b-main', text, lang));
  const line = el('div', 'b-thinking');
  line.append(el('span', 'dot'), el('span', 'dot'), el('span', 'dot'));
  const label = ai.usable && !ai.active.loaded ? (lang === 'ar' ? 'جارٍ تجهيز الذكاء الاصطناعي…' : 'Yapay zeka hazırlanıyor…') : (lang === 'ar' ? 'جارٍ الترجمة…' : 'Çevriliyor…');
  line.append(el('span', 'b-note', label));
  b.append(line);
  return b;
}

function buildMissBubble(text, lang) {
  const b = el('div', 'bubble said miss');
  b.append(textLine('b-main', text, lang));
  const needsAi = !ai.usable;
  let note;
  if (needsAi) {
    note = lang === 'ar'
      ? 'هذه الجملة تحتاج إلى حزمة الذكاء الاصطناعي. نزّلها مرة واحدة لتترجم أي جملة بدون إنترنت.'
      : 'Bu cümle için Yapay Zeka Paketi gerekiyor. Bir kez indir, sonra her cümleyi internetsiz çevirsin.';
  } else {
    note = lang === 'ar' ? 'تعذّرت الترجمة. حاول مرة أخرى.' : 'Çeviri yapılamadı. Tekrar dene.';
  }
  b.append(textLine('b-note', note, lang));
  if (needsAi) {
    const btn = el('button', 'primary-btn small', lang === 'ar' ? '⬇ تنزيل الحزمة' : '⬇ Paketi indir');
    btn.type = 'button';
    btn.addEventListener('click', openAiSheet);
    b.append(btn);
  }
  return b;
}

// ---------- İnternetsiz paketler (çeviri + ses) ----------
const aiSheet = $('#ai-sheet');
const mb = (bytes) => Math.round(bytes / 1e6);
const PACKS = { ai, asr };
const WHAT = { ai: 'Her cümle internetsiz çevriliyor.', asr: 'Mikrofon internetsiz çalışıyor.' };
const packSizeMB = (duo) => (FORCE_LITE ? duo.packs.lite.sizeMB : duo.packs.full.sizeMB + (duo.liteFirst ? duo.packs.lite.sizeMB : 0));

function packStatusText(duo) {
  const { job } = duo;
  if (job?.status === 'downloading') {
    const name = job.which === 'lite' ? 'Hafif paket' : 'Tam paket';
    const step = job.steps > 1 ? ` (${job.step}/${job.steps})` : '';
    const ready = job.which === 'full' && duo.usable ? ' Bu sırada hafif paketle kullanabilirsin.' : '';
    return job.total ? `${name}${step} iniyor: ${mb(job.loaded)} / ${mb(job.total)} MB. Ekranı açık tut.${ready}` : `${name}${step} iniyor…`;
  }
  if (job) return 'Hazırlanıyor…';
  if (duo.error) return 'Olmadı: ' + duo.error + (duo.usable ? ' İnmiş olan paket çalışmaya devam ediyor.' : '');
  if (!duo.usable) return duo.packs.full.isInstalled() ? 'İnternetsiz çeviri için hafif paket gerekiyor.' : 'Henüz indirilmedi.';
  const which = duo.mode === 'full' ? 'Tam paket' : 'Hafif paket';
  const cores = duo.active.threads > 1 ? ` (${duo.active.threads} çekirdek)` : '';
  return `✓ ${which} hazır. ${WHAT[duo.id]}${cores}`;
}
function packAction(duo) {
  if (duo.job) return null;
  if (duo.error) return { text: 'Kaldığı yerden devam et', run: duo.install };
  if (!duo.usable) {
    // Hafif paket hiç inmemişken tam paket engelliyse yalnızca hafif iner
    const size = duo.guard.blocked() ? duo.packs.lite.sizeMB : packSizeMB(duo);
    return { text: `İndir (≈${size} MB)`, run: duo.install };
  }
  if (duo.missingBackup) return { text: `Güvence paketini indir (≈${duo.packs.lite.sizeMB} MB)`, run: duo.install };
  if (duo.canUpgrade) return { text: `Tam paketi indir (≈${duo.packs.full.sizeMB} MB)`, run: duo.install };
  if (duo.mode === 'lite' && !FORCE_LITE && duo.packs.full.isInstalled()) return { text: 'Tam paketi yeniden dene', run: () => { duo.retryFull(); return duo.install(); }, offline: true };
  return null;
}
function renderPack(duo) {
  const card = $(`.pack-card[data-pack="${duo.id}"]`, aiSheet);
  const { job } = duo;
  const bar = $('.ai-bar', card);
  bar.hidden = !job;
  bar.classList.toggle('indeterminate', !!job && !job.total);
  $('.ai-bar-fill', card).style.width = (job?.total ? Math.min(100, Math.round((job.loaded / job.total) * 100)) : 100) + '%';
  const act = packAction(duo);
  const btn = $('.ai-download', card);
  btn.hidden = !act;
  if (act) btn.textContent = act.text;
  $('.ai-remove', card).hidden = !!job || !(duo.packs.full.isInstalled() || duo.packs.lite.isInstalled());
  $('.pack-size', card).textContent = `≈${packSizeMB(duo)} MB`;
  $('.pack-model', card).textContent = (duo.active || (FORCE_LITE ? duo.packs.lite : duo.packs.full)).title;
  const st = $('.ai-status', card);
  st.className = 'ai-status ' + (job ? 'busy' : duo.error ? 'error' : duo.usable ? 'ready' : 'none');
  st.textContent = packStatusText(duo);
  const note = $('.pack-note', card);
  const text = duo.missingBackup && duo.usable && !job
    ? 'Tam paket bu telefonda çökerse internetsiz çeviri kalmaz. Küçük güvence paketi bunu önler.'
    : duo.note;
  note.hidden = !text;
  note.textContent = text;
}
function renderAi() {
  renderPack(ai); renderPack(asr);
  const btn = $('#btn-ai');
  const duos = Object.values(PACKS);
  btn.dataset.state = duos.some((d) => d.error) ? 'error' : duos.some((d) => d.job) ? 'loading' : ai.usable ? 'ready' : 'none';
  btn.title = ai.usable ? 'İnternetsiz paketler: hazır' : 'İnternetsiz paketleri indir';
}
function renderProfile() {
  $('.ai-profile-text', aiSheet).textContent = FORCE_LITE
    ? 'Hafif paketleri seçtin: küçük ve hızlı, ama çeviri ve ses tanıma daha zayıf.'
    : 'Önce küçük paket iner ve çeviri hemen başlar, sonra tam paket iner.';
  $('.ai-profile-switch', aiSheet).textContent = FORCE_LITE ? 'Tam paketlere geç' : 'Yalnız hafif paketleri kullan';
  $('.ai-legal', aiSheet).textContent = 'M2M100 © Meta (MIT). OPUS-MT © Helsinki-NLP (Apache-2.0). Whisper © OpenAI (MIT). Cümle seti: Tatoeba, CC BY 2.0 FR.';
}
$('.ai-profile-switch', aiSheet).addEventListener('click', () => {
  setProfile(FORCE_LITE ? 'full' : 'lite');
  location.reload();
});
async function openAiSheet() {
  renderProfile();
  renderAi();
  if (!aiSheet.open) aiSheet.showModal();
  const info = await storageInfo();
  const free = info.quota ? Math.max(0, info.quota - info.usage) : 0;
  $('.ai-storage', aiSheet).textContent = free
    ? `Bu cihazda uygulamaya ayrılan boş alan: ≈${(free / 1e9).toFixed(1)} GB${info.persisted ? ' · kalıcı saklama açık' : ''}`
    : '';
}
for (const duo of Object.values(PACKS)) {
  duo.on((d, event) => {
    renderAi();
    if (event?.fellBack) toast(d.usable ? `${d.note} Hafif paketle devam ediyorum.` : `${d.note} Hafif paketi indirmen gerekiyor.`);
  });
  const card = $(`.pack-card[data-pack="${duo.id}"]`, aiSheet);
  $('.ai-download', card).addEventListener('click', async () => {
    const act = packAction(duo);
    if (!act) return;
    if (!navigator.onLine && !act.offline) { toast('İndirmek için bir kez internete bağlanman gerekiyor.'); return; }
    await act.run();
    if (duo.usable && !duo.error) toast(duo.id === 'ai' ? 'Çeviri paketi hazır. Artık her cümle internetsiz çevriliyor.' : 'Ses paketi hazır. Mikrofon artık internetsiz çalışıyor.');
    if (duo.id === 'ai') removeOldModels();
  });
  $('.ai-remove', card).addEventListener('click', async () => {
    await duo.uninstall();
    toast('Paket bu cihazdan silindi.');
  });
}
buildDiagnostics($('.diag', aiSheet), { version: APP_VERSION, packs: PACKS, regions: () => ({ ar: regionOf('ar') }), toast });
$('#btn-ai').addEventListener('click', openAiSheet);
$('.sheet-close', aiSheet).addEventListener('click', () => aiSheet.close());

// ---------- Mikrofon ----------
// Ses paketi varsa: tamamen internetsiz (Whisper). Yoksa: tarayıcının kendi
// ses tanıması (çoğu telefonda internet ister).
let recording = null;
function setMicState(side, on) {
  document.querySelectorAll('.mic-btn').forEach((m) => m.classList.remove('on'));
  if (on) $('.mic-btn', panes[side]).classList.add('on');
  state.listeningSide = on ? side : null;
}

async function toggleMic(side) {
  if (state.listeningSide === side) {
    if (recording) recording.stop(); else stopListening();
    return;
  }
  if (state.listeningSide) { if (recording) recording.cancel(); else stopListening(); }

  const offlineReady = asr.usable;
  if (offlineReady && canRecord()) return recordOffline(side);
  if (canListen() && navigator.onLine) return listenOnline(side);
  if (canRecord()) {
    toast('İnternetsiz mikrofon için Ses Paketi gerekiyor.');
    openAiSheet();
    return;
  }
  toast('Bu tarayıcı mikrofonu desteklemiyor. Yazarak kullanabilirsin.');
}

const MIC_ERRORS = {
  NotAllowedError: 'Mikrofon izni verilmedi. Tarayıcı ayarlarından bu site için mikrofona izin ver, sonra tekrar dokun.',
  NotFoundError: 'Mikrofon bulunamadı. Yazarak ya da hazır cümlelerle devam edebilirsin.',
  NotReadableError: 'Mikrofonu başka bir uygulama kullanıyor. Onu kapatıp tekrar dene.',
  NoAudioError: 'Mikrofondan ses gelmedi. Mikrofona bir kez daha dokun.',
};

async function recordOffline(side) {
  const pane = panes[side];
  const input = $('.composer-input', pane);
  const mic = $('.mic-btn', pane);
  const lang = state.langs[side];
  const isAr = lang === 'ar';
  const idle = () => { input.placeholder = placeholderText(side); };
  $('.stt-ask', pane)?._cancel();

  const listenOnce = createSttFlow({
    lang,
    phrases: examplePhrases(lang, regionOf(lang)).map((p) => p.text),
    isKnown: (t) => isKnownSentence(t, lang, state.langs[other(side)]),
    ask: (q) => askHeard(side, q),
    async record() {
      try {
        setMicState(side, true);
        input.placeholder = isAr ? 'أستمع… تكلّم' : 'Dinliyorum… konuş';
        recording = await startRecording({ onLevel: (v) => mic.style.setProperty('--level', v.toFixed(2)) });
        const { audio, heardSpeech, error } = await recording.done;
        if (error) throw Object.assign(new Error(error), { name: error });
        const heard = heardSpeech && audio.length >= 16000 * 0.4;
        if (!heard) toast(isAr ? 'لم أسمع شيئًا، حاول مرة أخرى.' : 'Ses duyulmadı, tekrar dene.');
        return { audio, seconds: audio.length / 16000, heardSpeech: heard };
      } catch (err) {
        toast(MIC_ERRORS[err?.name] || 'Mikrofon açılamadı. Tekrar dene ya da yaz.');
        return null;
      } finally {
        recording = null;
        setMicState(side, false);
        mic.style.removeProperty('--level');
        idle();
      }
    },
    async transcribe(audio) {
      input.placeholder = isAr ? 'جارٍ تحويل الصوت إلى نص…' : 'Yazıya dökülüyor…';
      mic.classList.add('busy');
      try { return await transcribe(audio, lang); } finally { mic.classList.remove('busy'); idle(); }
    },
  });

  try {
    const res = await listenOnce();
    if (!res) return;
    const weak = res.words?.filter((w) => w.p < STT_LIMITS.markWordBelow).map((w) => w.text);
    handleUtterance(side, res.text, { weak });
  } catch (err) {
    if (!asr.usable) { toast('Ses paketi bu telefonun belleğine sığmadı. Hafif ses paketini indir.'); openAiSheet(); }
    else toast('Ses yazıya dökülemedi: ' + (err?.message || 'hata'));
  }
}

// "Bunu mu dedin?" kartı: ses tanıma emin değilse çevirmeden önce sorar
function askHeard(side, { verdict, text, words, suggestions }) {
  return new Promise((resolve) => {
    const lang = state.langs[side];
    const ar = lang === 'ar';
    const feed = $('.feed', panes[side]);
    clearHint(feed);
    const card = el('div', 'bubble said stt-ask');
    const done = (answer) => { card.remove(); resolve(answer); };
    card._cancel = () => done(null);
    const unclear = verdict === 'retry';
    card.append(textLine('b-label', unclear ? (ar ? 'لم أسمع جيدًا. اقترب وتكلّم مرة أخرى.' : 'İyi duyamadım. Biraz yaklaşıp tekrar söyle.') : (ar ? 'هل قلت هذا؟' : 'Bunu mu dedin?'), lang));
    const option = (t, cls) => {
      const b = el('button', cls);
      b.type = 'button';
      b.append(t);
      b.addEventListener('click', () => done(typeof t === 'string' ? t : t.textContent));
      return b;
    };
    const again = el('button', 'primary-btn small', ar ? '🎙 أعد الكلام' : '🎙 Tekrar söyle');
    again.type = 'button';
    again.addEventListener('click', () => done('retry'));
    const choices = el('div', 'stt-choices');
    if (text) {
      const weak = words?.filter((w) => w.p < STT_LIMITS.markWordBelow).map((w) => w.text);
      choices.append(option(markWeak(textLine('stt-heard', text, lang), weak), 'stt-option heard-option'));
    }
    for (const s of suggestions) choices.append(option(textLine('stt-heard', s, lang), 'stt-option'));
    const foot = el('div', 'b-foot');
    if (text) {
      const fix = el('button', 'edit-btn', ar ? '✏️ عدّل' : '✏️ Düzelt');
      fix.type = 'button';
      fix.addEventListener('click', () => {
        const input = $('.composer-input', panes[side]);
        input.value = text; autoGrow(input); input.focus();
        done(null);
      });
      foot.append(fix);
    }
    const no = el('button', 'edit-btn', ar ? 'إلغاء' : 'Vazgeç');
    no.type = 'button';
    no.addEventListener('click', () => done(null));
    foot.append(no);
    if (unclear) card.append(again, choices, foot); else card.append(choices, again, foot);
    addBubble(feed, card);
    // Kart kısa ekrana sığmayabilir: soru ve duyulan cümle görünür kalsın
    hideToast();
    // offsetTop kullanılır: karşıdaki panel 180° dönük, ekran koordinatları ters çıkar
    feed.scrollTop = card.offsetTop - (card.offsetParent === feed ? 0 : feed.offsetTop) - 6;
  });
}

function listenOnline(side) {
  const pane = panes[side];
  const input = $('.composer-input', pane);
  setMicState(side, true);
  listen(speechCode(state.langs[side]), {
    onPartial: (t) => { input.value = t; autoGrow(input); },
    onFinal: (t) => { input.value = ''; autoGrow(input); if (t.trim()) handleUtterance(side, t.trim()); },
    onError: (err) => {
      if (err === 'not-allowed' || err === 'service-not-allowed') toast('Mikrofon izni verilmedi.');
      else if (err === 'network') toast('Tarayıcının mikrofonu internet istiyor. İnternetsiz mikrofon için Ses Paketi\'ni indir.');
      else if (err !== 'no-speech' && err !== 'aborted') toast('Ses anlaşılamadı, tekrar dene.');
    },
    onEnd: () => { if (state.listeningSide === side) setMicState(side, false); },
  });
}

// ---------- Örnek cümleler ----------
const sheet = $('#phrase-sheet');
let phraseCat = 'all';
// Acil numaralar: kaynağı ve kontrol tarihi görünür, doğrulanmamış olan işaretlidir
function buildEmergency(ar) {
  const box = el('div', 'phrase-sos');
  const data = EMERGENCY[regionOf('ar')];
  const say = (tr, arText) => (ar ? arText : tr);
  if (!data) {
    box.append(el('p', 'sos-note warn', say('Bu ülkenin acil numaraları henüz yok. Çevrendekilere ya da otele sor.', 'أرقام الطوارئ لهذا البلد غير متوفرة بعد.')));
    return box;
  }
  const checked = new Date(data.checkedAt + 'T12:00:00');
  const date = checked.toLocaleDateString(ar ? 'ar-EG' : 'tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
  if (Date.now() - checked > EMERGENCY_STALE_DAYS * 86400000) {
    box.append(el('p', 'sos-note warn', say('Bu bilgi eski olabilir. Uygulamayı internet varken güncelle.', 'قد تكون هذه المعلومات قديمة.')));
  }
  for (const n of data.list) {
    const row = el('div', 'sos-row');
    const a = el('a', 'sos-num', `📞 ${ar ? n.ar : n.tr} ${n.num}`);
    a.href = 'tel:' + n.num;
    row.append(a, n.status === 'official'
      ? el('span', 'sos-note', say('✓ Resmi kaynakta var', '✓ من مصدر رسمي'))
      : el('span', 'sos-note warn', say(`⚠ Resmi kaynaktan doğrulanmadı. Ulaşamazsan ${n.instead}'yi ara.`, `⚠ غير مؤكد من مصدر رسمي. إن لم يُجب اتصل بـ ${n.instead}.`)));
    box.append(row);
  }
  box.append(el('p', 'sos-note', say(`Kaynaktan son kontrol: ${date}. Numaralar aranarak denenmedi.`, `آخر مراجعة: ${date}`)));
  return box;
}

function openPhrases(side) {
  const lang = state.langs[side];
  const ar = lang === 'ar';
  const region = regionOf(lang);
  const all = examplePhrases(lang, region);
  const list = $('.sheet-list', sheet);
  const cats = $('.phrase-cats', sheet);
  const search = $('.phrase-search', sheet);
  sheet.dir = LANGUAGES[lang].dir;
  search.value = '';
  search.placeholder = ar ? 'ابحث…' : 'Cümle ara…';
  const fold = (t) => normalize(t, lang);

  function render() {
    const q = fold(search.value);
    list.innerHTML = '';
    list.dir = LANGUAGES[lang].dir;
    const shown = CATEGORIES.filter((c) => q || phraseCat === 'all' || c.id === phraseCat);
    for (const c of shown) {
      const items = all.filter((p) => p.cat === c.id && (!q || fold(p.text).includes(q) || fold(p.tr).includes(q)));
      if (!items.length) continue;
      if (shown.length > 1) list.append(el('h3', 'phrase-group', `${c.icon} ${ar ? c.ar : c.tr}`));
      if (c.id === 'acil') list.append(buildEmergency(ar));
      const wrap = el('div', 'phrase-wrap');
      for (const p of items) {
        const b = el('button', 'phrase', p.text);
        b.type = 'button'; b.lang = lang;
        b.addEventListener('click', () => { sheet.close(); handleUtterance(side, p.text); });
        wrap.append(b);
      }
      list.append(wrap);
    }
    if (!list.children.length) list.append(el('p', 'phrase-empty', ar ? 'لا توجد نتائج. اكتب الجملة واضغط إرسال.' : 'Bulunamadı. Cümleyi yazıp gönder, yapay zeka çevirsin.'));
    for (const b of cats.children) b.setAttribute('aria-selected', String(b.dataset.cat === phraseCat));
  }

  cats.innerHTML = '';
  for (const c of [{ id: 'all', icon: '📚', tr: 'Tümü', ar: 'الكل' }, ...CATEGORIES]) {
    const b = el('button', 'cat-chip', `${c.icon} ${ar ? c.ar : c.tr}`);
    b.type = 'button'; b.dataset.cat = c.id; b.setAttribute('role', 'tab');
    b.addEventListener('click', () => { phraseCat = c.id; search.value = ''; render(); list.scrollTop = 0; });
    cats.append(b);
  }
  search.oninput = render;
  render();
  $('.sheet-title', sheet).textContent = ar ? 'جمل جاهزة' : 'Hazır cümleler';
  sheet.classList.toggle('flipped', side === 'b' && state.faceToFace && !isWide());
  sheet.showModal();
  cats.querySelector('[aria-selected="true"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
}
$('.sheet-close', sheet).addEventListener('click', () => sheet.close());
sheet.addEventListener('click', (e) => { if (e.target === sheet) sheet.close(); });

// ---------- Karşılıklı mod ----------
function isWide() { return window.matchMedia('(min-width: 820px)').matches; }
function applyFaceToFace() {
  document.body.classList.toggle('face-to-face', state.faceToFace);
  $('#btn-face').setAttribute('aria-pressed', String(state.faceToFace));
}
$('#btn-face').addEventListener('click', () => { state.faceToFace = !state.faceToFace; store.set('faceToFace', state.faceToFace); applyFaceToFace(); });
$('#btn-swap').addEventListener('click', swapLangs);

// ---------- Bildirim ----------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 4200);
}

function hideToast() { $('#toast').hidden = true; }

// ---------- Bağlantı ve offline durumu ----------
// navigator.onLine sadece ağa bağlı olup olmadığını söyler; Wi-Fi'ye bağlı ama
// internet yoksa yanılır. Bu yüzden küçük bir dosyayı gerçekten isteyerek kontrol ediyoruz.
let netState = null;
function showNet(online) {
  if (online === netState) return;
  netState = online;
  const pill = $('#net');
  pill.classList.toggle('offline', !online);
  $('.net-text', pill).textContent = online ? 'Çevrimiçi' : 'Çevrimdışı';
  pill.title = online ? 'İnternet bağlantısı var' : 'İnternet yok — ÇekÇevir yine de çalışır';
  document.body.classList.toggle('is-offline', !online);
}
async function checkNet() {
  if (!navigator.onLine) { showNet(false); return; }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const res = await fetch(`manifest.webmanifest?ping=${Date.now()}`, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(timer);
    showNet(res.ok);
  } catch (_) {
    showNet(false);
  }
}
function updateNet() { showNet(navigator.onLine); checkNet(); }
window.addEventListener('online', updateNet);
// İnternet geri gelince yarım kalan yapay zeka indirmesine kendiliğinden devam et
window.addEventListener('online', async () => {
  for (const duo of [ai, asr]) {
    if (duo.error && (await duo.partialMB()) > 0) { toast('İnternet geldi, indirme kaldığı yerden sürüyor.'); await duo.install(); }
  }
});
window.addEventListener('offline', updateNet);
document.addEventListener('visibilitychange', () => { if (!document.hidden) checkNet(); });
setInterval(() => { if (!document.hidden) checkNet(); }, 20000);

function setOfflineReady(ready) {
  $('#offline-ready').hidden = !ready;
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      await navigator.serviceWorker.ready;
      setOfflineReady(true);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw?.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) toast('ÇekÇevir güncellendi. Yeni sürüm bir sonraki açılışta aktif.');
        });
      });
    } catch (err) {
      console.warn('[ÇekÇevir] service worker kaydedilemedi', err);
    }
  });
}

// ---------- Ana ekrana ekle ----------
let deferredPrompt = null;
const installBtn = $('#btn-install');
const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredPrompt = e; installBtn.hidden = false; });
window.addEventListener('appinstalled', () => { installBtn.hidden = true; toast('ÇekÇevir ana ekrana eklendi.'); });
if (isIOS && !isStandalone()) installBtn.hidden = false;

installBtn.addEventListener('click', async () => {
  if (deferredPrompt) {
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null; installBtn.hidden = true;
  } else if (isIOS) {
    $('#ios-help').showModal();
  } else {
    toast('Tarayıcı menüsünden "Ana ekrana ekle" seçeneğini kullanabilirsin.');
  }
});
$('#ios-help .sheet-close').addEventListener('click', () => $('#ios-help').close());

// ---------- Başlat ----------
$('#version').textContent = 'v' + APP_VERSION;
buildPane('a');
buildPane('b');
applyFaceToFace();
updateNet();
renderAi();
// Paketleri aynı anda değil sırayla aç: telefonda bellek tepe noktası düşük kalsın
(async () => {
  for (const duo of [ai, asr]) {
    const crash = await duo.recover();
    if (crash) toast(duo.guard.blocked()
      ? `Tam ${duo.id === 'ai' ? 'çeviri' : 'ses'} paketi bu telefonun belleğine sığmadı. ${duo.usable ? 'Hafif paketle devam ediyorum.' : 'AI düğmesinden hafif paketi indir.'}`
      : 'Uygulama geçen sefer beklenmedik şekilde kapandı. Yine olursa hafif pakete geçeceğim.');
  }
  await ai.warmUp();
  await asr.warmUp();
  removeOldModels();
})();

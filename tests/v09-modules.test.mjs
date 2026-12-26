import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planInstall, createGuard, createFallback, verifyPart, benchmark, readDevice } from '../www/js/engine/memory-guard.js';
import { createResolver, spelling } from '../www/js/engine/resolver.js';
import { createCollector, wordScores, meanProbability, judge, suggest, createSttFlow } from '../www/js/engine/stt-confidence.js';

const memStore = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), del: (k) => m.delete(k) }; };
const packs = { lite: { sizeMB: 240, installed: false }, full: { sizeMB: 640, installed: false } };

test('Önce hafif paket, sonra tam paket; iPhone belleği bilinmese de denenir', () => {
  assert.deepEqual(planInstall({ device: { ramGB: null, freeMB: 9000 }, packs }).steps, ['lite', 'full']);
  assert.deepEqual(planInstall({ device: { ramGB: 2, freeMB: 9000 }, packs }), { steps: ['lite'], reasons: ['low-ram'] });
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 900 }, packs }), { steps: ['lite'], reasons: ['storage-full'] });
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 9000 }, packs, blockedFull: true }).steps, ['lite']);
  // v0.8'den gelen: tam paket var, güvence yok
  const old = { lite: packs.lite, full: { sizeMB: 640, installed: true } };
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 900 }, packs: old }).steps, ['lite']);
  // Ses: hafif yalnızca tam paket olmuyorsa
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 9000 }, packs, liteFirst: false }).steps, ['full']);
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 9000 }, packs: old, liteFirst: false, blockedFull: true }).steps, ['lite']);
});

test('Desteklenmeyen bilgi null kalır', async () => {
  const d = await readDevice({}, {});
  assert.equal(d.ramGB, null); assert.equal(d.freeMB, null); assert.equal(d.persisted, null);
});

test('Çökme sayımı: açılırken 1, çalışırken 2; motor değişince yeniden denenir', async () => {
  const store = memStore();
  const boot = async (engine = 'm1') => { const g = createGuard({ store, key: 'ai', engine }); await g.recover(); return g; };
  const die = () => new Promise(() => {});
  (await boot()).watch('run', die); // sekme öldü
  assert.equal((await boot()).blocked(), false);
  (await boot()).watch('run', die);
  assert.equal((await boot()).blocked(), true);
  assert.equal((await boot('m2')).blocked(), false);
  const g = await boot('m2');
  g.watch('load', die);
  g.pause(); // kullanıcı uygulamayı kapattı
  assert.equal((await boot('m2')).blocked(), false);
  (await boot('m2')).watch('load', die);
  assert.equal((await boot('m2')).blocked(), true);
});

test('Üst üste iki iş varken biri bitince iz silinmez; açık öbür sekme çökme sayılmaz', async () => {
  const store = memStore();
  const held = [];
  const locks = { request: (name) => { held.push({ name }); return new Promise(() => {}); }, query: async () => ({ held }) };
  const a = createGuard({ store, key: 'ai', engine: 'm', locks });
  a.watch('run', () => new Promise(() => {}));
  await a.watch('run', async () => {});
  const b = createGuard({ store, key: 'ai', engine: 'm', locks });
  assert.equal(await b.recover(), null);
  held.length = 0; // ilk sekme öldü
  assert.equal((await b.recover()).stage, 'run');
});

test('Bellek hatasında ve zaman aşımında hafif motora geçer, başka hatayı gizlemez', async () => {
  const engine = (run, ready = true) => ({ ready: () => ready, load: async () => {}, release() {}, run });
  const make = (run, { timeoutMs = 1000, liteReady = true } = {}) => {
    const reasons = [];
    const guard = createGuard({ store: memStore(), key: 'ai', engine: 'm' });
    return { reasons, guard, e: createFallback({ full: engine(run), lite: engine(async () => 'hafif', liteReady), guard, timeoutMs, onFallback: (r) => reasons.push(r) }) };
  };
  const a = make(async () => { throw new Error('memory access out of bounds'); });
  assert.equal(await a.e.run('x'), 'hafif'); assert.deepEqual(a.reasons, ['memory']); assert.equal(a.e.mode, 'lite'); assert.ok(a.guard.blocked());
  const b = make(() => new Promise(() => {}), { timeoutMs: 20 });
  assert.equal(await b.e.run('x'), 'hafif'); assert.deepEqual(b.reasons, ['timeout']); assert.equal(b.guard.blocked(), false);
  await assert.rejects(make(async () => { throw new Error('bilinmeyen dil'); }).e.run('x'), /bilinmeyen dil/);
  // Hafif paket yoksa yavaş sonuç beklenir
  const slow = make(() => new Promise((r) => { setTimeout(() => r('tam'), 60); }), { timeoutMs: 10, liteReady: false });
  assert.equal(await slow.e.run('x'), 'tam');
});

test('Parça doğrulama ve hız ölçümü', async () => {
  assert.equal(await verifyPart(new Blob(['abc']), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'), true);
  assert.equal(await verifyPart(new Blob(['abd']), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'), false);
  let t = 0;
  assert.deepEqual(await benchmark(async (ms) => { t += ms; }, [9000, 100, 200], { clock: () => t }), { medianMs: 200, firstMs: 9000, slow: false });
});

const resolver = (user = [], ai = async (t) => `YZ:${t}`) => createResolver({
  lang: 'tr', ai,
  sources: [
    { id: 'user', entries: user },
    { id: 'phrasebook', entries: [{ source: 'Nereye gidiyorsun?', text: 'HAZIR' }, { source: 'Klima çalışmıyor', text: 'KLİMA-BOZUK' }] },
    { id: 'tatoeba', entries: [{ source: 'Nereye gidiyordun?', text: 'KORPUS' }, { source: 'Babam oldu', text: 'OLDU' }, { source: 'Havalimanına nasıl gidebilirim?', text: 'HAVA' }] },
  ],
});

test('Öncelik: düzeltme > bütün tam eşleşmeler > yakın eşleşme > yapay zeka', async () => {
  assert.equal((await resolver().resolve('Nereye gidiyordun?')).text, 'KORPUS');
  assert.equal((await resolver([{ source: 'nereye gidiyordun', text: 'BENİM' }]).resolve('Nereye gidiyordun?')).engine, 'user');
  assert.deepEqual((({ text, match }) => ({ text, match }))(await resolver().resolve('Havalimanına nasıl gidebilrim?')), { text: 'HAVA', match: 'fuzzy' });
  assert.equal((await resolver().resolve('Klima çalışıyor')).engine, 'ai');
});

test('"öldü" ile "oldu" karışmaz, Türkçe harfsiz yazım yine bulunur', async () => {
  assert.equal((await resolver().resolve('Babam öldü')).engine, 'ai');
  assert.equal((await resolver().resolve('Babam oldu')).match, 'exact');
  assert.equal((await resolver().resolve('havalimanina nasil gidebilirim')).match, 'folded');
  assert.equal(spelling('Teşekkürlerrr', 'Teşekkürler', 'tr'), 'exact');
});

test('Düzeltme lehçeye özel saklanabilir', async () => {
  const r = resolver([{ source: 'Nasılsın?', text: 'MISIR', region: 'EG' }]);
  assert.equal((await r.resolve('nasılsın', { region: 'EG' })).text, 'MISIR');
  assert.equal((await r.resolve('nasılsın', { region: 'SA' })).engine, 'ai');
});

test('Güven puanı: olasılık, sözcük birleştirme, karar', () => {
  const c = createCollector();
  c.push(new Float32Array([0, 10, 0])); c.push(new Float32Array([1, 1, 1]));
  assert.equal(c.steps[0].id, 1);
  assert.ok(c.steps[0].logprob > -0.001);
  assert.ok(Math.abs(Math.exp(c.steps[1].logprob) - 1 / 3) < 1e-6);
  const vocab = [' su', ' isti', 'yorum', ''];
  const steps = [{ id: 0, logprob: -0.1 }, { id: 1, logprob: -0.2 }, { id: 2, logprob: -2 }, { id: 3, logprob: -9 }];
  const w = wordScores(steps, (ids) => ids.map((i) => vocab[i]).join(''));
  assert.deepEqual(w.map((x) => x.text), ['su', 'istiyorum']);
  assert.ok(Math.abs(w[1].p - Math.exp(-2)) < 1e-9);
  assert.ok(meanProbability(steps.slice(0, 2)) > 0.8);
  assert.equal(judge({ text: 'su istiyorum', mean: 0.9, seconds: 1.5 }), 'accept');
  assert.equal(judge({ text: 'su istiyorum', mean: 0.6, seconds: 1.5 }), 'ask');
  assert.equal(judge({ text: '', mean: 0.9, seconds: 1.5 }), 'retry');
  assert.equal(judge({ text: 'bir iki üç dört beş altı yedi sekiz', mean: 0.9, seconds: 1 }), 'ask');
});

test('Öneriler, soru kartı ve tekrar akışı', async () => {
  const phrases = ['Hesap lütfen', 'Hesabı alabilir miyim?', 'Klima çalışmıyor'];
  assert.deepEqual(suggest('hesap lutfe', phrases, 'tr'), ['Hesap lütfen']);
  const make = (heard, answers, known = false) => {
    const asked = [];
    let i = 0;
    const flow = createSttFlow({
      lang: 'tr', phrases, isKnown: async () => known,
      record: async () => ({ audio: null, seconds: 1, heardSpeech: true }),
      transcribe: async () => heard[i++],
      ask: async (q) => { asked.push(q); return answers.shift(); },
    });
    return { flow, asked };
  };
  const a = make([{ text: 'hesap lutfe', mean: 0.3 }, { text: 'hesap lütfe', mean: 0.6 }], ['retry', 'Hesap lütfen']);
  assert.equal((await a.flow()).text, 'Hesap lütfen');
  assert.deepEqual(a.asked.map((q) => q.verdict), ['retry', 'ask']);
  const b = make([{ text: 'Hesap lütfen', mean: 0.6 }], [], true);
  assert.equal((await b.flow()).text, 'Hesap lütfen'); assert.equal(b.asked.length, 0);
  // Çok düşük puanda hazır cümleye benzemesi yetmez: uydurma olabilir
  const c = make([{ text: 'Hesap lütfen', mean: 0.2 }], [null], true);
  assert.equal(await c.flow(), null); assert.equal(c.asked.length, 1);
});

test('Acil numaralar: her birinin durumu ve kontrol tarihi var', async () => {
  const { EMERGENCY } = await import('../www/js/data/phrases.js');
  for (const c of Object.values(EMERGENCY)) {
    assert.match(c.checkedAt, /^\d{4}-\d\d-\d\d$/);
    for (const n of c.list) { assert.match(n.num, /^\d{3,}$/); assert.ok(n.status === 'official' || n.instead); }
  }
});

test('Paket özetleri dosya boyutuyla tutarlı', async () => {
  const { PACK_HASHES } = await import('../www/js/data/pack-hashes.js');
  for (const [id, m] of Object.entries(PACK_HASHES)) for (const [f, i] of Object.entries(m.files)) {
    assert.equal(i.parts.length, Math.ceil(i.size / (16 * 1024 * 1024)), id + '/' + f);
  }
});

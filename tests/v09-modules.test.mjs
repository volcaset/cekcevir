import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planInstall, createGuard, withFallback, verifyPart, benchmark, readDevice } from '../www/js/engine/memory-guard.js';
import { createResolver, spelling } from '../www/js/engine/resolver.js';
import { createCollector, wordScores, meanProbability, judge, suggest, createSttFlow } from '../www/js/engine/stt-confidence.js';

const memStore = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => m.set(k, v), del: (k) => m.delete(k) }; };
const packs = { lite: { sizeMB: 240, installed: false }, full: { sizeMB: 640, installed: false } };

test('Önce hafif paket, sonra tam paket; iPhone belleği bilinmese de denenir', () => {
  assert.deepEqual(planInstall({ device: { ramGB: null, freeMB: 9000 }, packs }).steps, ['lite', 'full']);
  assert.deepEqual(planInstall({ device: { ramGB: 2, freeMB: 9000 }, packs }), { steps: ['lite'], reasons: ['low-ram'] });
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 900 }, packs }), { steps: ['lite'], reasons: ['storage-full'] });
  assert.deepEqual(planInstall({ device: { ramGB: 8, freeMB: 9000 }, packs, blockedFull: true }).steps, ['lite']);
});

test('Desteklenmeyen bilgi null kalır', async () => {
  const d = await readDevice({}, {});
  assert.equal(d.ramGB, null); assert.equal(d.freeMB, null); assert.equal(d.persisted, null);
});

test('Çökme sayımı: yüklerken 1, çalışırken 2; yeni sürümde yeniden denenir', () => {
  const store = memStore();
  const boot = (appVersion = '0.9.0') => { const g = createGuard({ store, key: 'ai', appVersion }); g.recover(); return g; };
  boot().watch('run', () => new Promise(() => {})); // sekme öldü
  assert.equal(boot().blocked(), false);
  boot().watch('run', () => new Promise(() => {}));
  assert.equal(boot().blocked(), true);
  assert.equal(boot('0.9.1').blocked(), false);
  const g = boot('0.9.1');
  g.watch('load', () => new Promise(() => {}));
  g.pause(); // kullanıcı kapattı
  assert.equal(boot('0.9.1').blocked(), false);
  boot('0.9.1').watch('load', () => new Promise(() => {}));
  assert.equal(boot('0.9.1').blocked(), true);
});

test('Bellek hatasında ve zaman aşımında hafif motora geçer, başka hatayı gizlemez', async () => {
  const lite = { ready: () => true, run: async () => 'hafif' };
  const make = (run, timeoutMs = 1000) => {
    const reasons = [];
    const guard = createGuard({ store: memStore(), key: 'ai', appVersion: '1' });
    return { reasons, e: withFallback({ full: { ready: () => true, run }, lite, guard, timeoutMs, onFallback: (r) => reasons.push(r) }) };
  };
  const a = make(async () => { throw new Error('memory access out of bounds'); });
  assert.equal(await a.e.run('x'), 'hafif'); assert.deepEqual(a.reasons, ['memory']); assert.equal(a.e.mode, 'lite');
  const b = make(() => new Promise(() => {}), 20);
  assert.equal(await b.e.run('x'), 'hafif'); assert.deepEqual(b.reasons, ['timeout']);
  await assert.rejects(make(async () => { throw new Error('bilinmeyen dil'); }).e.run('x'), /bilinmeyen dil/);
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

test('Öneriler ve tekrar akışı sonlu', async () => {
  const phrases = ['Hesap lütfen', 'Hesabı alabilir miyim?', 'Klima çalışmıyor'];
  assert.deepEqual(suggest('hesap lutfe', phrases, 'tr'), ['Hesap lütfen']);
  let records = 0; let asks = 0;
  const flow = createSttFlow({
    lang: 'tr', phrases,
    record: async () => { records++; return { audio: null, seconds: 1, heardSpeech: true }; },
    transcribe: async () => ({ text: 'hesap lutfe', mean: 0.2, words: [] }),
    ask: async ({ suggestions }) => { asks++; return suggestions[0]; },
  });
  assert.equal(await flow(), 'Hesap lütfen');
  assert.equal(records, 2); assert.equal(asks, 1);
});

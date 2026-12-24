import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { greetings } from '../src/data/pixelGreetings.ts';
import { create, submit, initialOutcome } from '../src/lib/pixelChat.ts';
import { createDesktopVisit, preferenceKey, inactivityLimit } from '../src/lib/pixelMemory.ts';

const minute = 60_000, hour = 60 * minute, day = 24 * hour;
const start = Date.UTC(2026, 11, 24);

function profile() {
  let time = start, raw = null, writes = 0;
  const store = {
    getItem(key) { assert.equal(key, preferenceKey); return raw; },
    setItem(key, value) { assert.equal(key, preferenceKey); raw = value; writes++; },
    removeItem(key) { assert.equal(key, preferenceKey); raw = null; }
  };
  const begin = options => createDesktopVisit({
    storage: () => store, now: () => time, random: () => .2, reload: false, ...options
  });
  return {
    begin, store, writes: () => writes, read: () => JSON.parse(raw),
    async first(outcome = 'direct') {
      const visit = await begin()();
      assert.equal(visit.kind, 'first');
      visit.remember(outcome);
    },
    async next(ms, roll = .2, reload = false) {
      time += ms;
      const visit = await begin({ reload, random: () => roll })();
      return visit.greeting;
    }
  };
}

test('all 30 stable IDs match the approved two-line greetings verbatim, including punctuation', () => {
  assert.deepEqual(Object.keys(greetings).map(Number), Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(new Set(Object.values(greetings)).size, 30);
  // Digest of the approved IDs and copy, with one newline between the two parts.
  assert.equal(createHash('sha256').update(JSON.stringify(greetings)).digest('hex'),
    '1109123f684d0f98d8840a99f0a2bffc170372d1c1deb07bc663e2bbca8a1514');
  for (const text of Object.values(greetings)) {
    assert.equal(text.split('\n').length, 2);
    assert.doesNotMatch(text.replace(/[👀💀]/gu, ''), /\p{Extended_Pictographic}|\bbro\b/iu);
  }
});

test('no writes before a decision, strict effect replay and manual replay cannot change it', async () => {
  const p = profile();
  const begin = p.begin();
  assert.equal(begin(), begin());
  const first = await begin();
  assert.equal(p.writes(), 0);
  first.remember('corrected');
  first.remember('skipped');
  assert.equal(p.writes(), 1);
  assert.deepEqual(p.read(), {
    version: 1, onboardingStatus: 'completed', initialOutcome: 'corrected', lastVisitAt: start,
    usedGreetingIds: [], lastGreetingId: null, rapidRefreshCount: 0, lastRefreshAt: null
  });
  const again = p.begin();
  assert.equal((await again()).kind, 'return');
  assert.equal(await again(), await again());
  assert.equal(p.writes(), 2);
});

test('a hidden desktop never reads or writes preferences', async () => {
  let calls = 0;
  const visit = await profile().begin({ active: () => false, storage: () => { calls++; } })();
  visit.remember('skipped');
  assert.equal(calls, 0);
});

test('skip bypasses all greetings, rolling even on refresh, then expires', async () => {
  const p = profile();
  await p.first('skipped');
  assert.equal(await p.next(1, .98, true), null);
  assert.equal(await p.next(29 * day), null);
  assert.equal(p.read().lastVisitAt, start + 29 * day + 1);
  assert.equal(await p.next(30 * day), undefined);
  assert.equal(p.read(), null);
});

for (const [name, ms, reload, min, max] of [
  ['immediate reload', 0, true, 1, 5], ['59s reload', 59000, true, 1, 5],
  ['new tab at 59s', 59000, false, 21, 26], ['60s', minute, true, 6, 10],
  ['5h', 5 * hour, false, 6, 10], ['6h', 6 * hour, false, 11, 15],
  ['24h', day, false, 16, 20], ['29d', 29 * day, false, 16, 20],
  ['final millisecond', 30 * day - 1, false, 16, 20]
]) {
  test('time eligibility at ' + name, async () => {
    const p = profile();
    await p.first();
    const id = await p.next(ms, .4, reload);
    assert.ok(id >= min && id <= max);
    assert.equal(p.read().lastVisitAt, start + ms);
  });
}

test('exact rolling cutoff at 30 days of inactivity and later', async () => {
  assert.equal(inactivityLimit, 2_592_000_000);
  for (const days of [30, 31]) {
    const p = profile();
    await p.first();
    for (let i = 0; i < 3; i++) assert.ok(await p.next(29 * day));
    assert.equal(await p.next(days * day), undefined);
    assert.equal(p.read(), null);
  }
});

for (const [words, outcome, id] of [
  [['bears'], 'direct', 27], [['bear', 'bears'], 'corrected', 28],
  [['marker', 'bears'], 'recovered', 29], [['marker', 'x', 'y'], 'let-in', 30]
]) {
  test('callback only for ' + outcome, async () => {
    const chat = create(true);
    words.forEach((word, i) => assert.ok(submit(chat, word, 5000 * (i + 1))));
    assert.equal(initialOutcome(chat), outcome);
    const p = profile();
    await p.first(initialOutcome(chat));
    assert.equal(await p.next(hour, .95), id);
    assert.notEqual(await p.next(hour, .95), id);
    assert.equal(await p.next(day, .95), id);
    assert.ok(!JSON.stringify(p.read()).includes('marker'));
  });
}

test('independent pools exhaust, replenish and avoid repeats across boundaries', async () => {
  const p = profile();
  await p.first();
  for (let round = 0; round < 3; round++) {
    const humor = [], quick = [];
    for (let i = 0; i < 5; i++) {
      quick.push(await p.next(hour, .1));
      humor.push(await p.next(hour, .7));
    }
    humor.push(await p.next(hour, .7));
    assert.deepEqual(new Set(quick), new Set([6,7,8,9,10]));
    assert.deepEqual(new Set(humor), new Set([21,22,23,24,25,26]));
  }
  let prev;
  for (let i = 0; i < 24; i++) {
    const id = await p.next(8 * hour, i % 10 < 5 ? 0 : .59);
    assert.notEqual(id, prev);
    prev = id;
  }
});

test('three distinct reloads, then suppression until one minute without a rapid reload', async () => {
  const p = profile();
  await p.first();
  const ids = [];
  for (let i = 0; i < 3; i++) ids.push(await p.next(1000, .9, true));
  assert.equal(new Set(ids).size, 3);
  for (let i = 0; i < 4; i++) assert.equal(await p.next(59000, .9, true), null);
  assert.ok(await p.next(minute, .5, true) >= 6);
  assert.equal(p.read().rapidRefreshCount, 0);
  assert.ok(await p.next(0, .1, true) <= 5);
});

test('blocked, read-only or absent storage leaves the introduction skippable', async () => {
  const p = profile();
  await p.first();
  const fail = () => { throw new Error('denied'); };
  for (const storage of [fail, () => null, () => ({ ...p.store, setItem: fail }), () => ({ getItem: fail })]) {
    const visit = await p.begin({ storage })();
    assert.equal(visit.kind, 'first');
    visit.remember('skipped');
  }
  assert.equal(p.writes(), 1);
});

test('corrupted or unsupported preferences are discarded without touching other keys', async () => {
  const p = profile();
  await p.first();
  const good = p.read();
  for (const patch of [
    { version: 2 }, { lastVisitAt: -1 }, { lastVisitAt: start + 1 }, { lastVisitAt: 'oops' },
    { lastVisitAt: 0 }, { initialOutcome: 'constructor' }, { usedGreetingIds: [1,1] },
    { rapidRefreshCount: 4 }, { lastGreetingId: 999 }, { onboardingStatus: 'skipped' }, null
  ]) {
    p.store.setItem(preferenceKey, patch ? JSON.stringify({ ...good, ...patch }) : '{');
    assert.equal((await p.begin()()).kind, 'first');
    assert.equal(p.read(), null);
  }
});

test('multiple tabs keep the original decision and serialize later draws', async () => {
  const p = profile();
  const [a, b] = await Promise.all([p.begin()(), p.begin()()]);
  a.remember('direct');
  b.remember('skipped');
  assert.equal(p.read().initialOutcome, 'direct');
  let queue = Promise.resolve();
  const locks = { request(key, options, run) {
    assert.equal(key, preferenceKey);
    assert.equal(options.signal.aborted, false);
    queue = queue.then(run);
    return queue;
  } };
  const visits = await Promise.all([1,2,3].map(() => p.begin({ locks, reload: true })()));
  assert.equal(new Set(visits.map(v => v.greeting)).size, 3);
  assert.equal(p.read().rapidRefreshCount, 3);
});

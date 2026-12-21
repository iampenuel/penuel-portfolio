import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { GRACE_START, readingForDate } from '../src/data/grace.js';

const day = 86_400_000;
const start = Date.parse(GRACE_START);
const request = new Request('https://portfolio.example/api/daily-verse');
const fresh = async () => (await import('../api/daily-verse.js?instance=' + randomUUID())).GET;
const responseFor = (canonical, first, last, text = 'Synthetic test content.') => ({
  canonical, parsed: [[first, last]], passage_meta: [{ canonical }], passages: [text]
});
const one = responseFor('John 3:16', 43003016, 43003016);

function provider(t, now, respond, configured = true) {
  t.mock.timers.enable({ apis: ['Date'], now });
  const key = randomUUID();
  const env = process.env;
  // Isolate the synthetic credential. No real secrets or requests are needed.
  process.env = configured ? { ESV_API_KEY: key } : {};
  t.after(() => { process.env = env; });
  const queries = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin + url.pathname, 'https://api.esv.org/v3/passage/text/');
    assert(options.headers.Authorization === 'Token ' + key);
    assert.equal(options.redirect, 'error');
    assert(options.signal instanceof AbortSignal);
    assert(!url.href.includes(key));
    for (const option of ['passage-references', 'verse-numbers', 'first-verse-numbers', 'footnotes', 'headings']) {
      assert.equal(url.searchParams.get('include-' + option), 'false');
    }
    queries.push(url.searchParams.get('q'));
    return respond(queries.length);
  });
  return queries;
}

test('keyless, locked to today and independent of caller input', async t => {
  provider(t, start, () => assert.fail('unexpected upstream request'), false);
  const get = await fresh();
  for (const query of ['?day=4', '?q=Genesis', '?date=2028-01-01']) {
    assert.equal((await get(new Request(request.url + query))).status, 400);
  }
  const data = await (await get(request)).json();
  assert.deepEqual(data, { ...readingForDate(GRACE_START), text: null });
  assert.equal(globalThis.fetch.mock.callCount(), 0);
});

test('coalesces concurrent reads, preserves text and expires exactly at midnight', async t => {
  const calls = provider(t, start + day - 1500, n => Response.json(n === 1 ? one :
    responseFor('Romans 5:8', 45005008, 45005008, '  Case, punctuation — preserved.\n')));
  const get = await fresh();
  const results = await Promise.all(Array.from({ length: 12 }, () => get(request)));
  assert.deepEqual(calls, ['John 3:16']);
  for (const r of results) {
    assert.match(r.headers.get('Vercel-CDN-Cache-Control'), /s-maxage=1,/);
    assert.deepEqual(await r.json(), { ...readingForDate(GRACE_START), text: one.passages[0] });
  }
  t.mock.timers.tick(1400);
  assert.match((await get(request)).headers.get('Vercel-CDN-Cache-Control'), /s-maxage=0,/);
  t.mock.timers.tick(100);
  const next = await get(request);
  assert.equal((await next.json()).text, 'Case, punctuation — preserved.');
  assert.match(next.headers.get('Vercel-CDN-Cache-Control'), /s-maxage=86400,/);
  assert.deepEqual(calls, ['John 3:16', 'Romans 5:8']);
});

test('wrong references, incomplete ranges, extra passages and provider failures fail closed', async t => {
  const range = responseFor('Ephesians 2:8–9', 49002008, 49002009);
  const errors = [
    { ...range, parsed: [[49002008,49002008]] }, { ...range, parsed: [[49002007,49002009]] },
    { ...range, parsed: [[49002008,49002009],[49002010,49002010]] },
    { ...range, canonical: 'Ephesians 2:9' }, { ...range, passage_meta: one.passage_meta },
    { ...range, passages: ['a','b'] }, { ...range, passages: [' '] }, null
  ];
  const replies = [
    ...errors.map(value => () => Response.json(value)),
    () => new Response('not json'), () => new Response('internal detail', { status: 429 }),
    () => { throw new Error('private diagnostic'); }, () => Response.json(range)
  ];
  const calls = provider(t, start + 2 * day, n => replies[n - 1]());
  const get = await fresh();
  for (let n = 1; n < replies.length; n++) {
    const r = await get(request);
    assert.match(r.headers.get('Vercel-CDN-Cache-Control'), /s-maxage=300,/);
    assert.deepEqual(await r.json(), { ...readingForDate(new Date(start + 2*day).toISOString().slice(0,10)), text: null });
    await get(request);
    assert.equal(calls.length, n);
    t.mock.timers.tick(300_000);
  }
  assert.equal((await (await get(request)).json()).text, range.passages[0]);
  assert(calls.every(q => q === 'Ephesians 2:8-9'));
});

test('a late request cannot replace the next day’s verified response', async t => {
  let finish;
  const delayed = new Promise(resolve => { finish = resolve; });
  const next = responseFor('Romans 5:8', 45005008, 45005008, 'Next day fixture.');
  const calls = provider(t, start + day - 10, n => n === 1 ? delayed : Response.json(next));
  const get = await fresh();
  const early = get(request);
  t.mock.timers.tick(10);
  const current = await (await get(request)).json();
  finish(Response.json(one));
  assert.equal(current.text, next.passages[0]);
  assert.deepEqual(await (await early).json(), current);
  assert.deepEqual(await (await get(request)).json(), current);
  assert.equal(calls.length, 2);
});

test('three-verse and single-chapter readings stay whole', async t => {
  const calls = provider(t, start + 4 * day, n => Response.json(n === 1
    ? responseFor('1 Corinthians 15:3–5', 46015003, 46015005)
    : responseFor('Jude 24–25', 65001024, 65001025)));
  const get = await fresh();
  assert.equal((await (await get(request)).json()).text, one.passages[0]);
  t.mock.timers.tick(352 * day);
  assert.equal((await (await get(request)).json()).text, one.passages[0]);
  assert.deepEqual(calls, ['1 Corinthians 15:3-5', 'Jude 1:24-25']);
});

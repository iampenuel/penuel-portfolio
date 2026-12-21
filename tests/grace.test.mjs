import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { GRACE_START, readingForDate } from '../src/data/grace.js';
import { watchDesktopClock } from '../src/lib/desktopTime.ts';

const day = 86_400_000;
const dateAt = i => new Date(Date.parse(GRACE_START) + i * day).toISOString().slice(0, 10);
const at = i => readingForDate(dateAt(i));

test('ordered kit references, official links, numbered verse counts and non-overlap', () => {
  const books = new Set(), verses = new Set(), lengths = [0, 0, 0];
  const projection = [];
  for (let i = 0; i < 365; i++) {
    const { reference, esvUrl } = at(i);
    projection.push([i + 1, reference, esvUrl]);
    assert.equal(esvUrl, 'https://www.esv.org/' + reference.replaceAll(' ', '+') + '/');
    const [, book, chapter, first, last = first] = reference.match(/^(.+) (\d+):(\d+)(?:-(\d+))?$/);
    const start = Number(first), end = Number(last);
    assert(Number(chapter) > 0 && start > 0 && end >= start && end - start <= 2);
    books.add(book);
    lengths[end - start]++;
    for (let n = start; n <= end; n++) {
      const id = book + ' ' + chapter + ':' + n;
      assert(!verses.has(id), id);
      verses.add(id);
    }
    for (const offset of [-365, 365, 730]) assert.equal(at(i + offset).reference, reference);
  }
  assert.equal(books.size, 42);
  assert.equal(verses.size, 465);
  assert.deepEqual(lengths, [273, 84, 8]);
  assert.deepEqual(projection.slice(0, 7).map(row => row[1]), [
    'John 3:16', 'Romans 5:8', 'Ephesians 2:8-9', 'Romans 8:28',
    '1 Corinthians 15:3-5', '1 John 4:9', 'John 13:34-35'
  ]);
  assert.equal(at(364).reference, 'Revelation 22:20-21');
  assert.equal(at(365).reference, at(0).reference);
  // SHA-256 of JSON.stringify(kit.readings.map(r => [r.day, r.reference, r.esvUrl])).
  assert.equal(createHash('sha256').update(JSON.stringify(projection)).digest('hex'),
    '776079699236f4f196a54c3351ae657327e5a20a276454a0f371531cb101a9c1');
});

test('clocks in multiple zones, reloads and redeploys use the same UTC day across leap and year boundaries', async t => {
  const original = process.env.TZ;
  t.after(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  const nextBuild = await import('../src/data/grace.js?another-build');
  for (const tz of ['Pacific/Honolulu', 'America/New_York', 'Europe/London', 'Asia/Kathmandu', 'Pacific/Kiritimati']) {
    process.env.TZ = tz;
    for (const start of ['2027-12-31', '2028-02-28', '2028-02-29', '2028-03-12', '2028-11-05']) {
      const midnight = Date.parse(start) + day;
      const before = new Date(midnight - 1).toISOString().slice(0, 10);
      const after = new Date(midnight).toISOString().slice(0, 10);
      assert.deepEqual(readingForDate(before), nextBuild.readingForDate(start));
      assert.equal(readingForDate(after).reference, at((midnight - Date.parse(GRACE_START)) / day).reference);
      assert.notEqual(readingForDate(before).reference, readingForDate(after).reference);
    }
  }
});

test('one menu timer crosses midnight UTC and catches up on wake without doubling timers', t => {
  const midnight = Date.parse(dateAt(365));
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: midnight - 50 });
  globalThis.window = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  globalThis.document = Object.assign(new EventTarget(), { hidden: false });
  t.after(() => { delete globalThis.window; delete globalThis.document; });
  const seen = [];
  const stop = watchDesktopClock(now => seen.push(readingForDate(now.toISOString().slice(0, 10))));
  t.mock.timers.tick(50);
  assert.deepEqual(seen, [at(364), at(365)]);
  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(day * 3);
  assert.equal(seen.length, 2);
  document.hidden = false;
  for (const [target, event] of [[document,'visibilitychange'], [document,'resume'], [window,'pageshow'], [window,'focus']]) {
    target.dispatchEvent(new Event(event));
    assert.deepEqual(seen.at(-1), at(368));
  }
  t.mock.timers.tick(60_000);
  assert.equal(seen.length, 7);
  stop();
  document.dispatchEvent(new Event('resume'));
  t.mock.timers.tick(day);
  assert.equal(seen.length, 7);
});

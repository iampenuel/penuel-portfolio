import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopTime, calendarMonth } from '../src/lib/desktopTime.ts';
import { disconnectedListening, listeningView } from '../src/lib/nowPlaying.ts';

test('menu and widget share local time in both formats across midnight', () => {
  const now = new Date(2026, 11, 31, 23, 59);
  assert.deepEqual(desktopTime(now, false), { digits: '11:59', menu: '11:59 PM', date: 'Thu Dec 31' });
  assert.equal(desktopTime(now, true).menu, '23:59');
  now.setMinutes(60);
  assert.deepEqual(desktopTime(now, false), { digits: '12:00', menu: '12:00 AM', date: 'Fri Jan 1' });
  assert.equal(desktopTime(now, true).digits, '00:00');
  assert.equal(calendarMonth(now).month, 'January');
  now.setHours(12, 5);
  assert.equal(desktopTime(now, false).menu, '12:05 PM');
});

test('Sunday-first calendar handles leap days and months spanning six weeks', () => {
  assert.deepEqual(calendarMonth(new Date(2024, 1, 29)), {
    month: 'February', start: 4, count: 29, sixWeeks: false, today: 29
  });
  assert.deepEqual(calendarMonth(new Date(2026, 7, 31)), {
    month: 'August', start: 6, count: 31, sixWeeks: true, today: 31
  });
  const february = calendarMonth(new Date(2026, 1, 28));
  assert.equal(february.count, 28);
  assert.equal(february.start, 0);
});

const now = new Date('2026-09-14T12:00:00Z');
const data = {
  title: 'A long title '.repeat(20), artist: 'Test artist', source: 'YouTube Music',
  url: 'https://example.org/track', artwork: '/assets/cover.png',
  status: 'now-playing', updatedAt: now.toISOString()
};
const view = (changes) => listeningView({ isSample: false, data: { ...data, ...changes } }, now);

test('desktop shows only fresh active listening as playing', () => {
  assert.equal(view({}).label, 'Now Playing');
  assert.equal(view({}).playing, true);
  assert.equal(view({}).title, data.title);
  assert.equal(view({ status: 'paused' }).label, 'Paused');
  assert.equal(view({ status: 'paused' }).playing, false);
  assert.equal(view({ status: 'recently-played' }).label, 'Recently Played');
  for (const status of ['paused', 'now-playing']) {
    const recent = view({ status, updatedAt: '2026-09-14T11:29:59Z' });
    assert.equal(recent.label, 'Recently Played');
    assert.equal(recent.playing, false);
  }
});

test('desktop never leaks titles, artwork or URLs from private, sample or expired data', () => {
  const idle = listeningView(disconnectedListening, now);
  assert.equal(idle.title, 'Nothing Playing');
  assert.deepEqual(listeningView({ isSample: true, data }, now), idle);
  for (const [changes, title] of [
    [{ status: 'private' }, 'Private'],
    [{ status: 'nothing-playing' }, 'Nothing Playing'],
    [{ status: 'unavailable' }, 'Unavailable'],
    [{ updatedAt: 'invalid' }, 'Unavailable'],
    [{ updatedAt: '2026-09-13T11:59:59Z' }, 'Unavailable'],
    [{ updatedAt: '2026-09-14T12:06:00Z' }, 'Unavailable']
  ]) {
    const result = view(changes);
    assert.equal(result.title, title);
    assert.equal(result.artwork, null);
    assert.equal(result.url, null);
    assert.equal(result.playing, false);
    assert.notEqual(result.artist, data.artist);
  }
});

test('missing artwork and unsafe links do not suppress valid music metadata', () => {
  const paused = view({ status: 'paused', artwork: null, url: 'javascript:void(0)' });
  assert.equal(paused.artwork, null);
  assert.equal(paused.url, null);
  assert.equal(paused.artist, data.artist);
  assert.equal(view({ artwork: '//example.org/image' }).artwork, null);
  assert.equal(view({}).url, data.url);
});

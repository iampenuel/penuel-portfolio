import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verses, verseForDate } from '../src/data/verses.ts';
import { desktopTime, nextLocalMidnight, watchDesktopClock } from '../src/lib/desktopTime.ts';

test('menu clock preserves both formats across midnight and noon', () => {
  const now = new Date(2026, 11, 31, 23, 59);
  assert.deepEqual(desktopTime(now, false), { menu: '11:59 PM', date: 'Thu Dec 31' });
  assert.equal(desktopTime(now, true).menu, '23:59');
  now.setMinutes(60);
  assert.deepEqual(desktopTime(now, false), { menu: '12:00 AM', date: 'Fri Jan 1' });
  assert.equal(desktopTime(now, true).menu, '00:00');
  now.setHours(12, 5);
  assert.equal(desktopTime(now, false).menu, '12:05 PM');
});

test('the existing mobile verses advance once per local day', () => {
  const start = new Date(2026, 6, 13);
  for (let day = 0; day < 2 * verses.length; day++) {
    const early = new Date(start.getFullYear(), start.getMonth(), start.getDate() + day);
    const late = new Date(early);
    late.setHours(23, 59, 59, 999);
    const current = verseForDate(early);
    assert.equal(current, verses[day % verses.length]);
    assert.equal(verseForDate(late), current);
    assert.equal(verseForDate(new Date(late.toISOString())), current);
    assert.notEqual(verseForDate(nextLocalMidnight(late)).reference, current.reference);
  }
});

test('local midnight handles leap days, month and year boundaries', () => {
  for (const [start, next] of [
    ['2024-02-28', '2024-02-29'], ['2024-02-29', '2024-03-01'],
    ['2026-02-28', '2026-03-01'], ['2026-12-31', '2027-01-01']
  ]) {
    const last = new Date(start + 'T23:59:59.999');
    const midnight = nextLocalMidnight(last);
    assert.deepEqual(midnight, new Date(next + 'T00:00:00'));
    assert.equal(verseForDate(midnight), verses[(verses.indexOf(verseForDate(last)) + 1) % verses.length]);
  }
});

test('a 23-hour or 25-hour day still has exactly one reading', (t) => {
  const original = process.env.TZ;
  t.after(() => {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  });
  process.env.TZ = 'America/New_York';
  for (const [day, hours] of [['2026-03-08', 23], ['2026-11-01', 25]]) {
    const start = new Date(day + 'T00:00:00');
    const midnight = nextLocalMidnight(start);
    assert.equal(midnight - start, hours * 3_600_000);
    assert.equal(verseForDate(start), verseForDate(new Date(midnight.getTime() - 1)));
    assert.equal(verseForDate(midnight), verses[(verses.indexOf(verseForDate(start)) + 1) % verses.length]);
  }
});

test('one timer advances an open desktop, resyncs on return, and stops on cleanup', (t) => {
  const start = new Date(2026, 11, 31, 23, 59, 59, 750);
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: start.getTime() });
  const browser = Object.assign(new EventTarget(), { setTimeout, clearTimeout });
  const tab = Object.assign(new EventTarget(), { hidden: false });
  globalThis.window = browser;
  globalThis.document = tab;
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });

  const readings = [];
  const stop = watchDesktopClock(now => readings.push(verseForDate(now)));
  t.mock.timers.tick(249);
  assert.deepEqual(readings, [verseForDate(start)]);
  t.mock.timers.tick(1);
  assert.equal(readings.length, 2);
  assert.equal(readings.at(-1), verseForDate(new Date(2027, 0, 1)));

  tab.hidden = true;
  tab.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(2 * 86_400_000);
  browser.dispatchEvent(new Event('focus'));
  assert.equal(readings.length, 2);
  tab.hidden = false;
  tab.dispatchEvent(new Event('visibilitychange'));
  assert.equal(readings.at(-1), verseForDate(new Date(2027, 0, 3)));
  for (const event of ['pageshow', 'focus']) {
    const next = nextLocalMidnight(new Date());
    t.mock.timers.setTime(next.getTime());
    browser.dispatchEvent(new Event(event));
    assert.equal(readings.at(-1), verseForDate(next));
  }
  const count = readings.length;
  t.mock.timers.tick(59_999);
  assert.equal(readings.length, count);
  t.mock.timers.tick(1);
  assert.equal(readings.length, count + 1);
  stop();
  browser.dispatchEvent(new Event('focus'));
  browser.dispatchEvent(new Event('pageshow'));
  tab.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(60_000);
  assert.equal(readings.length, count + 1);
});

test('the desktop alone loads the reading with a passage link and one attribution button', () => {
  const read = path => readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
  const desktop = read('components/PortfolioDesktop.tsx');
  const css = read('styles/desktop.css');
  const widget = read('components/DesktopVerse.tsx');
  assert.deepEqual((desktop + widget).match(/className="[^"]*-widget"/g), ['className="verse-widget"']);
  const card = widget.match(/<aside className="verse-widget"[\s\S]*?<\/aside>/)[0];
  assert.match(card, /VERSE OF THE DAY[\s\S]*?<a href=\{esvUrl\} target="_blank" rel="noopener noreferrer"/);
  assert.equal(card.match(/<button\b/g).length, 1);
  const footer = card.split('className="verse-footer">')[1];
  assert.match(footer, /<span>Curated daily rotation<\/span>\s*<button\b/);
  assert.match(footer, /aria-controls="esv-scripture-attribution"[\s\S]*?>\s*ESV Scripture attribution\s*<\/button>/);
  assert.doesNotMatch(footer, /<svg|tabIndex|onMouse|onKey/);
  assert.match(desktop, /lazy\(\(\) => import\('\.\/DesktopVerse'\)\)/);
  assert.match(desktop, /area.width > 0 && now && [\s\S]*?<DesktopVerse\s+date=\{now.toISOString\(\).slice\(0, 10\)\}/);
  assert.doesNotMatch(desktop, /verseForDate|data\/grace/);
  assert.match(widget, /readingForDate\(date\)/);
  assert.match(desktop, /watchDesktopClock\(setNow\)/);
  assert.doesNotMatch(desktop + css, /verse-note|DesktopWidgets|desktop-widgets|listening-widget|clock-widget|calendar-days|weather-widget/i);
  assert.match(css, /furred-duo-[\da-f]+-1672\.webp'\) center bottom \/ contain no-repeat/);
  assert.doesNotMatch(css, /dapper-bears|pinstripe-wallpaper|midnight-bears-charcoal/i);
  assert.match(css, /github-profile\.png/);
  assert.match(desktop, /<DesktopDock/);
});

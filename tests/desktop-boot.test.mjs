import test from 'node:test';
import assert from 'node:assert/strict';
import { blinkAmount, bootFrame, bootTiming, drawLenses, startDesktopBoot } from '../src/lib/desktopBoot.ts';

test('desktop boot uses a single short blink', () => {
  assert.deepEqual([0, 225, 260, 295, 354, 375, 393, 950, 2000].map(blinkAmount),
    [0, .42, .75, 1, .68, .28, 0, 0, 0]);
});

test('the lens overlay draws only for the blink and the single sweep', () => {
  let marks = 0;
  let clips = 0;
  const ctx = new Proxy({}, {
    get: (_, key) => () => {
      if (key === 'clip') clips++;
      if (key === 'fillRect') marks++;
      if (key === 'createLinearGradient') return { addColorStop() {} };
    }
  });
  for (const t of [0, 100, 425, 1021, 3500]) drawLenses(ctx, t);
  assert.equal(marks, 0);
  drawLenses(ctx, 295);
  assert.ok(marks > 0);
  const afterBlink = marks;
  drawLenses(ctx, 620);
  assert.equal(marks, afterBlink + 2);
  assert.equal(clips, 4);
});

test('an unresolved visual asset cannot complete the ring', () => {
  let previous = 0;
  for (let t = 0; t < bootTiming.limit; t += 16) {
    const f = bootFrame(t, null);
    assert.ok(f.progress >= previous && f.progress < 1);
    assert.equal(f.opacity, 1);
    previous = f.progress;
  }
});

test('both cached and delayed launches finish the ring before fading', () => {
  for (const ready of [50, 2120]) {
    const start = Math.max(ready, bootTiming.finishAt);
    assert.deepEqual(bootFrame(start, ready), bootFrame(start, null));
    assert.deepEqual(bootFrame(start + bootTiming.closeRing, ready), { progress: 1, opacity: 1 });
    const fadeAt = start + bootTiming.closeRing + bootTiming.hold;
    const half = bootFrame(fadeAt + bootTiming.fade / 2, ready);
    assert.equal(half.opacity, .5);
    assert.deepEqual(bootFrame(fadeAt + bootTiming.fade, ready), { progress: 1, opacity: 0 });
  }
});

// Advance the controller one browser paint at a time, including the microtasks
// from image decoding. No real timers, network requests, or animation delays.
function desktop(t) {
  let nextId = 0;
  const frames = new Map();
  const browser = Object.assign(new EventTarget(), {
    matchMedia: () => ({ matches: false }),
    requestAnimationFrame(fn) { frames.set(++nextId, fn); return nextId; },
    cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn, ms) { assert.equal(ms, bootTiming.limit); this.deadline = fn; return 1; },
    clearTimeout() { this.deadline = null; }
  });
  const home = Object.assign(new EventTarget(), {
    clientWidth: 1440,
    folders: Array.from({ length: 4 }, () => ({ decode: async () => {} })),
    tiles: [],
    clock: { offsetWidth: 0 },
    querySelectorAll(selector) { return selector.includes('folders') ? this.folders : this.tiles; },
    querySelector(selector) { return selector.includes('datetime') ? this.clock : { offsetWidth: 40 }; }
  });
  const arc = { style: {} };
  const face = { querySelector: () => null };
  const layer = Object.assign(new EventTarget(), {
    style: {}, dataset: {}, closest: () => home,
    querySelector: selector => selector === '.boot-mark' ? face : arc
  });
  const globals = {
    window: browser, document: new EventTarget(),
    getComputedStyle: el => ({ backgroundImage: el === home ? 'url("/wall.webp")' : 'url("/portrait.png")' }),
    Image: class { async decode() {} }
  };
  const original = new Map();
  for (const [key, value] of Object.entries(globals)) {
    original.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  let time = 0;
  t.mock.method(performance, 'now', () => time);
  const finish = t.mock.fn();
  const cleanup = startDesktopBoot(layer, 4, 2, finish);
  t.after(() => {
    cleanup();
    for (const [key, previous] of original) {
      if (previous) Object.defineProperty(globalThis, key, previous);
      else delete globalThis[key];
    }
  });
  async function paint(ms) {
    await new Promise(resolve => setImmediate(resolve));
    time = ms;
    for (const [id, draw] of [...frames]) if (frames.delete(id)) draw(ms);
  }
  return { home, layer, arc, browser, paint, frames, finish, cleanup };
}

test('waits for every tile, other pending decodes after a failure, the clock and a paint', async t => {
  const { home, layer, arc, paint, finish } = desktop(t);
  const delayed = Promise.withResolvers();
  await paint(1100);
  home.tiles.push({ decode: async () => { throw new Error('Unavailable'); } });
  await paint(1350);
  home.tiles.push({ decode: () => delayed.promise });
  await paint(1600);
  await paint(1950);
  delayed.resolve();
  await paint(2100);
  await paint(2350);
  home.clock.offsetWidth = 50;
  await paint(2500);
  await paint(2700);
  assert.ok(Number(arc.style.strokeDashoffset) > 0);
  assert.equal(layer.style.opacity, '1');
  await paint(2880);
  assert.equal(arc.style.strokeDashoffset, '0');
  await paint(3160);
  assert.equal(finish.mock.callCount(), 1);
});

test('a skip, deadline or unmount cancels pending work and ignores late decodes', async t => {
  for (const action of ['pointerdown', 'deadline', 'unmount']) {
    await t.test(action, async t => {
      const { home, layer, browser, paint, frames, finish, cleanup } = desktop(t);
      const delayed = Promise.withResolvers();
      home.tiles.push({ decode: () => delayed.promise }, { decode: async () => {} });
      await paint(10);
      if (action === 'unmount') cleanup();
      else if (action === 'deadline') browser.deadline();
      else layer.dispatchEvent(new Event(action));
      delayed.resolve();
      await paint(5000);
      browser.dispatchEvent(new Event('keydown'));
      assert.equal(frames.size, 0);
      assert.equal(browser.deadline, null);
      assert.equal(finish.mock.callCount(), action === 'unmount' ? 0 : 1);
    });
  }
});

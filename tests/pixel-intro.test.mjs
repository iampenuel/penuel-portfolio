import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { create, coded, frame, submit, closingTip } from '../src/lib/pixelChat.ts';
import { metrics, pointTo, silhouette } from '../src/lib/pixelLayout.ts';

const { cases } = JSON.parse(readFileSync(new URL('./fixtures/pixel-intro.json', import.meta.url), 'utf8'));

// Advance visible time through each typing and message deadline, including
// deadlines rescheduled by replies that interrupt an earlier sequence.
for (const { name, reducedMotion, inputs, expected } of cases) {
  test('approved Pixel Penuel sequence — ' + name, () => {
    const chat = create(reducedMotion);
    let now = 0;
    function advance(until) {
      assert.ok(until >= now);
      let view = frame(chat, now);
      while (view.awaken <= until) {
        assert.ok(view.awaken > now);
        now = view.awaken;
        view = frame(chat, now);
        assert.equal(view.showGo, now >= expected.continueAt);
        assert.deepEqual(view.messages.map(m => m.body), expected.messages.slice(0, view.messages.length).map(m => m.body));
      }
      now = until;
      return frame(chat, now);
    }
    for (const input of inputs) {
      assert.equal(advance(input.at).showGo, false);
      assert.equal(submit(chat, input.value, now), input.accepted);
    }
    if (now < expected.continueAt) assert.equal(advance(expected.continueAt - 1).showGo, false);
    const last = advance(expected.continueAt);
    assert.deepEqual(last.messages.map(({ at, body, mine }) => ({ at, body, by: mine ? 'visitor' : 'pixel' })), expected.messages);
    assert.equal(last.showGo, true);
    assert.equal(last.typing, false);
    assert.equal(last.awaken, Infinity);
    assert.equal(chat.misses, expected.misses);
    assert.equal(chat.result, expected.outcome);
    assert.equal(closingTip(chat.result), expected.messagesTip);
    assert.equal(submit(chat, 'another guess', now), false);
    // No timer or repeated submit can move past the manual Continue step.
    assert.deepEqual(frame(chat, now + 86_400_000), last);
  });
}

test('only the current clue is actionable, and the first clue is free', () => {
  const chat = create();
  assert.equal(frame(chat, 210).typing, false);
  assert.equal(frame(chat, 211).typing, true);
  assert.equal(frame(chat, 4408).key, '');
  assert.equal(frame(chat, 4409).key, 'bear');
  submit(chat, '🐻', 4500);
  assert.equal(chat.misses, 0);
  assert.equal(frame(chat, 4500).key, '');
  assert.equal(frame(chat, 7448).key, 'bears');
  assert.equal(coded('🐻🐻'), 'bears');
  assert.equal(coded('ＢＥＡＲＳ'), 'bears');
  assert.equal(coded('bear2'), 'bear2');
});

test('skipping an interrupted chat and replaying starts with independent state', () => {
  const previous = create();
  submit(previous, 'oops', 75);
  const replay = create();
  assert.equal(frame(replay, 0).messages.length, 0);
  assert.equal(frame(replay, 6195).messages.length, 4);
  assert.equal(replay.misses, 0);
  assert.equal(replay.greeted, false);
  assert.equal(replay.corrected, false);
  submit(replay, 'bears', 6500);
  assert.equal(replay.result, 'clean');
  assert.equal(previous.through, false);
});

test('conversation dimensions match the approved reference and compact vertically on short screens', () => {
  for (const [width, height, x, top, w, h] of [
    [1280, 720, 433, 124, 414, 472], [1440, 900, 500, 200, 440, 501], [1728, 1117, 625.5, 285, 477, 548]
  ]) {
    const g = metrics(width, height);
    assert.deepEqual([g.left, g.y, g.W, g.total], [x, top, w, h]);
  }
  const short = metrics(720, 450);
  assert.ok(short.mini && short.y > 0 && short.total < 450 && short.font >= 16);
});

test('guide anchors on the image center and allows for the lifted Contact tile', () => {
  const rect = { left: 42, right: 108, top: 64, bottom: 118, width: 66 };
  const first = pointTo(rect, 300, 148, 1440, 900, 'folder', false);
  assert.equal(first.x, rect.right + 24);
  assert.equal(first.y + first.anchor, 91);
  assert.equal(first.side, 'left');
  const button = { left: 755, right: 805, top: 819, bottom: 869, width: 50 };
  const end = pointTo(button, 300, 148, 1440, 900, 'dock', false);
  assert.equal(end.x + end.anchor, 780);
  assert.equal(end.side, 'bottom');
  assert.ok(end.y < pointTo(button, 300, 148, 1440, 900, 'dock', true).y);
  assert.match(silhouette(300, 148, end.side, end.anchor), /162 171/);
});

test('scrollback stays anchored through replies and reflow, and sends resume following', async t => {
  const { observeThread } = await import('../src/components/usePixelThread.ts');
  const tokens = () => {
    const classes = new Set();
    return {
      add: key => classes.add(key), remove: key => classes.delete(key),
      toggle: (key, enabled) => enabled ? classes.add(key) : classes.delete(key),
      contains: key => classes.has(key)
    };
  };
  const rows = [{ offsetTop: 9, offsetHeight: 64 }, { offsetTop: 80, offsetHeight: 60 }];
  const lane = Object.assign(new EventTarget(), {
    scrollHeight: 360, clientHeight: 200, scrollTop: 0,
    classList: tokens(), querySelectorAll: () => rows
  });
  const latest = { hidden: true, classList: tokens() };
  const globals = { window: globalThis, cancelAnimationFrame() {}, matchMedia: () => ({ matches: true }) };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }
  const thread = observeThread(lane, latest);
  const incoming = () => thread.sync([{ mine: false }], true);
  incoming();
  assert.equal(lane.scrollTop, 160);
  lane.scrollTop = 92;
  lane.dispatchEvent(new Event('scroll'));
  lane.scrollHeight += 100;
  incoming();
  assert.equal(lane.scrollTop, 92);
  assert.equal(latest.hidden, false);
  assert.equal(latest.classList.contains('new'), true);
  const restore = thread.beforeResize();
  rows[1].offsetTop += 24;
  restore();
  assert.equal(lane.scrollTop, 116);
  thread.goTo(0);
  lane.scrollHeight += 70;
  incoming();
  assert.equal(lane.scrollTop, 0);
  thread.bottom();
  assert.equal(lane.scrollTop, 330);
  assert.equal(latest.hidden, true);
  thread.page(-1);
  assert.equal(lane.scrollTop, 160);
  thread.sync([{ mine: true }], true);
  assert.equal(lane.scrollTop, 330);
  lane.scrollHeight += 40;
  incoming();
  assert.equal(lane.scrollTop, 370);
  thread.dispose();
  lane.scrollTop = 0;
  lane.dispatchEvent(new Event('scroll'));
  assert.equal(latest.hidden, true);
});

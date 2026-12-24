// Run on an isolated Playwright page with a fresh origin and third-party traffic blocked.
// Accept a page from the browser harness so the portfolio needs no browser dependency.
import assert from 'node:assert/strict';
import { greetings } from '../../src/data/pixelGreetings.ts';
import { preferenceKey } from '../../src/lib/pixelMemory.ts';

export async function checkGuide(page, onStep = async () => {}) {
  const panel = page.locator('.pixel-guide');
  const press = key => page.keyboard.press(key);
  const focus = () => panel.evaluate(el => {
    const active = el.querySelector('button:focus');
    const s = getComputedStyle(active);
    return [active.classList.contains('next'), s.outlineStyle, parseFloat(s.outlineOffset)];
  });
  for (const title of ['About Me', 'Projects', 'Experience', 'Resume', 'Messages']) {
    await panel.locator('#pixel-title').filter({ hasText: title }).waitFor();
    await page.waitForTimeout(500);
    assert.deepEqual((await focus()).slice(0, 2), [true, 'none']);
    await onStep(title);
    await press('Tab');
    assert.deepEqual(await focus(), [false, 'solid', -4]);
    await press('Shift+Tab');
    assert.deepEqual(await focus(), [true, 'solid', -4]);
    if (title !== 'About Me') {
      await press('Shift+Tab');
      assert.deepEqual(await focus(), [false, 'solid', -4]);
      await press('Tab');
    }
    if (title === 'Experience') await panel.locator('.next').click();
    else await press('Enter');
  }
  await panel.waitFor({ state: 'detached' });
}

export async function checkReturn(page, { reduced = false, capture = async () => {}, dismiss = 'auto' } = {}) {
  const welcome = page.locator('.pixel-chat.returning');
  const desktop = page.locator('.desktop-surface');
  await welcome.waitFor();
  const start = Date.now();
  const hero = welcome.locator('.hero');
  const before = await hero.boundingBox();
  if (!reduced) await welcome.locator('.typing').waitFor({ timeout: 600 });
  await welcome.locator('.chip.arrive').waitFor();
  await page.waitForTimeout(reduced ? 30 : 270);
  const state = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), preferenceKey);
  assert.equal(await welcome.locator('.chip').count(), 1);
  assert.equal(await welcome.locator('.chip').textContent(), greetings[state.lastGreetingId]);
  assert.equal(await welcome.locator('input, .compose, .footer, .lane, .typing, button:not(.pixel-skip)').count(), 0);
  assert.equal(await page.locator('.pixel-guide').count(), 0);
  assert.equal(await welcome.locator('.identity').innerText(), 'Pixel Penuel');
  for (const selector of ['.headshot', '.stamp', '.pixel-skip', '.row.tail']) {
    assert.ok(await welcome.locator(selector).isVisible(), selector);
  }
  assert.ok(await desktop.evaluate(e => e.inert && getComputedStyle(e).filter.includes('blur(')));
  assert.equal(await page.locator('.pixel-frost').count(), 1);
  assert.ok(await page.evaluate(() => document.activeElement === document.body));
  assert.deepEqual(await hero.boundingBox(), before);
  const box = await welcome.locator('.conversation').boundingBox();
  const { width, height } = page.viewportSize();
  assert.ok(Math.abs(box.x + box.width / 2 - width / 2) <= 1);
  assert.ok(Math.abs(box.y + box.height / 2 - height / 2) <= 1);
  assert.ok(box.y > 0 && box.height + box.y < height);
  await capture(state.lastGreetingId);
  if (dismiss === 'escape') await page.keyboard.press('Escape');
  if (dismiss === 'skip') {
    await page.keyboard.press('Tab');
    assert.ok(await welcome.locator('.pixel-skip:focus').count());
    await page.keyboard.press('Enter');
  }
  await welcome.waitFor({ state: 'detached', timeout: 5500 });
  const elapsed = Date.now() - start;
  if (dismiss === 'auto') assert.ok(elapsed >= 2900 && elapsed < 5400, String(elapsed));
  assert.equal(await page.locator('.pixel-frost,.pixel-guide,.pixel-chat,.desktop-surface[inert]').count(), 0);
  assert.equal(await desktop.evaluate(e => getComputedStyle(e).filter), 'none');
  return { id: state.lastGreetingId, elapsed };
}

// Pass a fresh, isolated Playwright page configured for normal motion.
export async function verifyPixelReturn(page, url) {
  const preference = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), preferenceKey);
  await page.goto(url);
  await page.locator('.pixel-chat .reply').fill('bears');
  await page.keyboard.press('Enter');
  await page.locator('.continue').waitFor();
  assert.equal(await preference(), null);
  await page.locator('.continue').click();
  await checkGuide(page);
  assert.equal((await preference()).initialOutcome, 'direct');
  const ids = new Set();
  for (const dismiss of ['auto', 'escape', 'skip']) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    const { id } = await checkReturn(page, { dismiss });
    assert.ok(id >= 1 && id <= 5);
    ids.add(id);
  }
  assert.equal(ids.size, 3);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('.boot-screen').waitFor();
  await page.locator('.boot-screen').waitFor({ state: 'detached' });
  assert.equal(await page.locator('.desktop-surface[inert], .pixel-chat, .pixel-guide').count(), 0);
  const before = await preference();
  await page.locator('.menu-name').click();
  await page.locator('.pixel-chat .reply').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.pixel-chat').waitFor({ state: 'detached' });
  assert.deepEqual(await preference(), before);
}

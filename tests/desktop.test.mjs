import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { activeWindowId, createWindowState, defaultFrame, fitWindow, resizeWindow } from '../src/lib/desktopWindows.ts';
import { initialStack, prints, updateStack } from '../src/lib/desktopPhotos.ts';
import { portfolioApps } from '../src/data/portfolioApps.ts';

test('desktop starts clean except on a Field Notes route and maps each Dock app once', () => {
  const windows = createWindowState(false);
  assert.equal(activeWindowId(windows), undefined);
  assert.equal(activeWindowId(createWindowState(true)), 'field-notes');
  assert.deepEqual(portfolioApps.map(app => windows[app.desktop.windowId].id), [
    'projects', 'about', 'experience', 'resume', 'field-notes', 'contact', 'github', 'linkedin', 'rickroll'
  ]);
  assert.equal(windows.projects.maximized, false);
});

test('stacking ignores minimized and closed windows without losing saved frames', () => {
  const windows = createWindowState(false);
  Object.assign(windows.projects, { open: true, z: 30, x: 48 });
  Object.assign(windows['project-detail'], { open: true, z: 31 });
  assert.equal(activeWindowId(windows), 'project-detail');
  windows['project-detail'].minimized = true;
  assert.equal(activeWindowId(windows), 'projects');
  windows.projects.minimized = true;
  assert.equal(activeWindowId(windows), undefined);
  windows.projects.minimized = false;
  assert.equal(windows.projects.x, 48);
});

test('window fitting and maximization preserve preferred geometry across work area changes', () => {
  const { projects, 'field-notes': notes } = createWindowState(false);
  const area = { width: 1424, height: 745 };
  const small = { width: 1084, height: 555 };
  const regular = fitWindow(projects, area);
  assert.equal(regular.x, (area.width - projects.width) / 2);
  assert.deepEqual(fitWindow({ ...projects, maximized: true }, small), { x: 0, y: 0, ...small });
  assert.deepEqual(fitWindow({ ...notes, x: 200, y: -40 }, small),
    { x: 64, y: 0, width: 1020, height: 555 });
  assert.deepEqual(fitWindow(projects, area), regular);
});

test('every fresh frame is centered after fitting, including fractional workspace bounds', () => {
  const windows = createWindowState(false);
  assert.deepEqual(Object.values(windows).map(w => [w.id, w.width, w.height]), [
    ['intro', 610, 400], ['about', 920, 560], ['projects', 780, 500], ['project-detail', 780, 500],
    ['experience', 980, 720], ['resume', 980, 740], ['github', 640, 288], ['linkedin', 640, 288],
    ['rickroll', 840, 600], ['contact', 720, 558], ['field-notes', 1020, 760]
  ]);
  for (const state of Object.values(windows)) {
    for (const area of [{ width: 1424, height: 653.78125 }, { width: 1361, height: 795 }, { width: 597, height: 390 }]) {
      const { x, y, width, height } = fitWindow(state, area);
      assert.equal(width, Math.min(state.width, area.width));
      assert.equal(height, Math.min(state.height, area.height));
      assert.equal(2 * x + width, area.width);
      assert.equal(2 * y + height, area.height);
    }
  }
});

test('resizing either social profile horizontally preserves its compact height, even after enlarging', () => {
  const area = { width: 1264, height: 569 };
  for (const id of ['github', 'linkedin']) {
    const frame = fitWindow(defaultFrame(id), area);
    const narrow = resizeWindow(frame, { width: 470, height: frame.height }, area, id);
    assert.deepEqual(narrow, { ...frame, width: 470, height: 288 });
    const taller = resizeWindow(narrow, { width: 490, height: 400 }, area, id);
    assert.equal(taller.height, 400);
    assert.deepEqual(resizeWindow(taller, narrow, area, id), narrow);
  }
});

test('the four prints always pair the same photo, crop and word, including after wraparound', () => {
  const expected = [
    ['caritas', 'Caritas', 'event-portrait.webp', '49% 44%'],
    ['christi', 'Christi', 'icds-symposium-2026.webp', '80% 50%'],
    ['urget', 'urget', 'formal-event.jpg', '52% 36%'],
    ['nos', 'nos.', 'event-fun.webp', '50% 12%']
  ];
  let stack = initialStack;
  for (let i = 0; i < 12; i++) {
    const { key, word, src, position } = prints[stack.index];
    assert.deepEqual([key, word, src.split('/').pop(), position], expected[i % 4]);
    stack = updateStack(stack, 'activate');
  }
  assert.deepEqual(stack, { index: 0, back: false });
  for (const index of [3, 2, 1, 0]) {
    stack = updateStack(stack, -1);
    assert.deepEqual(stack, { index, back: false });
  }
});

test('flipping, activating the reverse and escaping keep the selected print, arrows always expose a front', () => {
  for (const index of prints.keys()) {
    const front = { index, back: false };
    const reverse = updateStack(front, 'turn');
    assert.deepEqual(reverse, { index, back: true });
    for (const action of ['activate', 'turn', 'return']) assert.deepEqual(updateStack(reverse, action), front);
    for (const direction of [-1, 1]) {
      assert.deepEqual(updateStack(reverse, direction), { index: (index + direction + 4) % 4, back: false });
    }
  }
  assert.deepEqual(initialStack, { index: 0, back: false });
});

test('the print frames, paper and handwritten inscription retain their approved bytes', () => {
  const artwork = {
    caritas: 'ec90cbd09cff4ebfa46d2f0ca7cc323ed0981dec52a6426dc9cc9cf9efbb4878',
    christi: 'ee3b277f78fe35bbaf893517b26772dae097cd70bc00ed605e242225746ed008',
    inscription: '4a9c345754ce5a826cba3ce05188bfd32afa6439adb279b9e24cf5bde087c99f',
    nos: '74b8e1a6a9a531a6eaa3609d2625d7191f1e36a6a53f4a104833ecde1ac43cfb',
    reverse: '0db4b08f1a17ec51ee93ba4a65e9fad6ebb61d01e1aaa911cfa6e3a55288f010',
    urget: '17040fd1fae2bc3f206763ea184d5c2c3e4ac63b877035c0687af1acfc04cf93',
  };
  for (const [key, digest] of Object.entries(artwork)) {
    const image = readFileSync(new URL('../public/assets/prints/' + key + '.webp', import.meta.url));
    assert.equal(createHash('sha256').update(image).digest('hex'), digest, key);
  }
});

test('desktop About preserves the five approved paragraphs and two separate, accessible print controls', () => {
  const source = readFileSync(new URL('../src/components/PortfolioDesktop.tsx', import.meta.url), 'utf8');
  const about = source.slice(source.indexOf('function DesktopAbout'), source.indexOf('const desktopResume'));
  const paragraphs = [...about.matchAll(/<p>(.*?)<\/p>/g)].map(m => m[1]);
  assert.equal(paragraphs.length, 5);
  assert.equal(createHash('sha256').update(paragraphs.join('\n\n')).digest('hex'),
    '59954e6433a00aceca1aac1420aa6ce43c88774bcb3def412d8ceca393cf6f6c');
  const stack = source.slice(source.indexOf('function PhotoStack'), source.indexOf('function DesktopAbout'));
  assert.equal(stack.match(/<button\b/g).length, 2);
  assert.match(stack, /aria-controls="about-prints" aria-expanded=\{back\}/);
  assert.match(stack, /data-print=\{print.key\}/);
  assert.match(stack, /lang="la"/);
  assert.match(stack, /The love of Christ<br \/>compels us\./);
  assert.match(source, /Caritas Christi urget nos\./);
  assert.match(source, /2 Corinthians 5:14/);
  assert.doesNotMatch(source, /Inspect prints|About-Me-Instant-Prints/);
  assert.match(stack, /role="status" aria-atomic="true"/);
  assert.match(stack, /aria-keyshortcuts="ArrowLeft ArrowRight"/);
  assert.doesNotMatch(stack, /Enter|Space|setInterval/);
  assert.doesNotMatch(source, /GITHUB PROFILE|LINKEDIN PROFILE|Building with purpose/);
});

test('About actions open desktop windows and leave outbound links to the profile windows', () => {
  const source = readFileSync(new URL('../src/components/PortfolioDesktop.tsx', import.meta.url), 'utf8');
  const actions = source.slice(source.indexOf('className="about-actions"'), source.indexOf('<PhotoStack />'));
  assert.match(actions, /onOpen\('contact', event\.currentTarget\)/);
  assert.match(actions, /\['github', 'linkedin'\]/);
  assert.match(actions, /onOpen\(id, event\.currentTarget\)/);
  assert.doesNotMatch(actions, /href=|secondary-button/);
  assert.match(source, /<DesktopAbout onOpen=\{openWindow\}/);
  const profile = source.slice(source.indexOf('function SocialProfile'), source.indexOf('export default function PortfolioDesktop'));
  assert.match(profile, /href=\{app\.externalUrl\} target="_blank" rel="noopener noreferrer"/);
});

test('the desktop viewer, downloads and fallback use matching versioned assets', () => {
  const desktop = readFileSync(new URL('../src/components/PortfolioDesktop.tsx', import.meta.url), 'utf8');
  const digest = path => createHash('sha256').update(readFileSync(new URL('../public/' + path, import.meta.url))).digest('hex');
  const pdf = 'resume/Penuel_Stanley-Zebulon_Resume.pdf';
  const png = 'assets/resume-preview.png';
  assert.equal(digest(pdf), 'bdfc6d74e1f10b3a97b0dd3ec37b15b4f355e16efe91d935ca8c57b32228b697');
  assert.equal(digest(png), '1a8c57de6ddee1e47bb443c2860f0f2cf6ec25609e71f9ef2335c645a8885a8e');
  for (const file of [pdf, png]) assert.ok(desktop.includes('/' + file + '?v=' + digest(file).slice(0, 12)));
  assert.equal(desktop.match(/href=\{desktopResume\} download/g).length, 2);
  assert.match(desktop, /data=\{desktopResume\} type="application\/pdf"/);
});

test('desktop controls retain readable normal, hover and pressed labels and a contrasting focus ring', () => {
  const css = readFileSync(new URL('../src/styles/desktop.css', import.meta.url), 'utf8');
  const colors = Object.fromEntries([...css.matchAll(/--([\w-]+): #([\da-f]{6});/g)].map(m => m.slice(1)));
  const luminance = hex => hex.match(/../g).reduce((sum, byte, i) => {
    const c = parseInt(byte, 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  }, 0);
  const contrast = (light, dark) => (luminance(light) + .05) / (luminance(dark) + .05);
  for (const key of ['blue', 'blue-hover', 'blue-pressed']) assert.ok(contrast('ffffff', colors[key]) >= 4.5);
  assert.ok(contrast(colors['blue-text'], colors['blue-secondary']) >= 4.5);
  for (const surface of ['1e1e20', '303033', '343437', '535357']) assert.ok(contrast(colors.ring, surface) >= 3);
  assert.doesNotMatch(css, /#(?:ffcb89|ffdaaa|ffd69c|23190e)/i);
});

test('user frames survive fitting and restore, and reset on a fresh opening', () => {
  const area = { width: 1424, height: 742 };
  for (const state of Object.values(createWindowState(false))) {
    const adjusted = { x: 30, y: 45, width: 713, height: 411 };
    const saved = { ...state, ...adjusted };
    assert.deepEqual(fitWindow({ ...saved, maximized: true }, area), { x: 0, y: 0, ...area });
    assert.deepEqual(fitWindow(saved, { width: 720, height: 420 }), { ...adjusted, x: 7, y: 9 });
    assert.deepEqual(fitWindow(saved, area), adjusted);
    assert.deepEqual(fitWindow({ ...saved, maximized: true, ...defaultFrame(state.id) }, area), fitWindow(state, area));
  }
});

test('resize keeps the top left fixed and both edges reachable in short windows', () => {
  const area = { width: 1084, height: 555 };
  const frame = { x: 140, y: 120, width: 700, height: 350 };
  assert.deepEqual(resizeWindow(frame, { width: 2500, height: 1500 }, area),
    { x: 140, y: 120, width: 944, height: 435 });
  assert.deepEqual(resizeWindow(frame, { width: 1, height: 1 }, area),
    { x: 140, y: 120, width: 420, height: 300 });
});

test('four desktop folders share the existing registry and open windows only on the active desktop', () => {
  const desktop = readFileSync(new URL('../src/components/PortfolioDesktop.tsx', import.meta.url), 'utf8');
  assert.match(desktop, /const desktopFolders = \['about-me', 'projects', 'experience', 'resume'\]/);
  assert.match(desktop, /area\.width > 0 && \(\s*<nav className="desktop-folders"/);
  const folders = desktop.match(/<nav className="desktop-folders"[\s\S]*?<\/nav>/)[0];
  assert.match(folders, /portfolioAppById\[id\]/);
  assert.match(folders, /<button[^]*?openWindow\(windowId, event\.currentTarget\)/);
  assert.match(folders, /src="\/assets\/folder\.png"/);
});

test('Dock and project actions use native activation and retain minimized content', () => {
  const source = name => readFileSync(new URL('../src/components/' + name + '.tsx', import.meta.url), 'utf8');
  const desktop = source('PortfolioDesktop');
  const dock = source('DesktopDock');
  assert.doesNotMatch(desktop + dock, /onDoubleClick|onKeyPress|keepMountedWhenMinimized|desktop-icon/i);
  assert.match(desktop, /hidden=\{state.minimized\}/);
  assert.match(desktop, /onOpenProject\(project, event.currentTarget\)/);
  assert.match(dock, /onOpen\(windowId, event.currentTarget\)/);
  assert.match(dock, /data-open=\{open\}/);
});

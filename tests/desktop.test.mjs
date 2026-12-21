import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activeWindowId, createWindowState, defaultFrame, fitWindow, resizeWindow } from '../src/lib/desktopWindows.ts';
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
    ['intro', 610, 400], ['about', 896, 704], ['projects', 780, 500], ['project-detail', 780, 500],
    ['experience', 980, 720], ['resume', 980, 740], ['github', 650, 460], ['linkedin', 690, 500],
    ['rickroll', 840, 600], ['contact', 720, 680], ['field-notes', 1020, 760]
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

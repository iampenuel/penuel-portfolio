import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { activeWindowId, createWindowState, fitWindow, resizeWindow } from '../src/lib/desktopWindows.ts';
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
  const { projects } = createWindowState(false);
  const area = { width: 1424, height: 745 };
  const small = { width: 1084, height: 555 };
  const regular = fitWindow(projects, area);
  assert.equal(regular.x, (area.width - projects.width) / 2);
  assert.deepEqual(fitWindow({ ...projects, maximized: true }, small), { x: 0, y: 0, ...small });
  assert.deepEqual(fitWindow({ ...projects, x: 200, y: -40 }, small),
    { x: 24, y: 0, width: 1060, height: 555 });
  assert.deepEqual(fitWindow(projects, area), regular);
});

test('resize keeps the top left fixed and both edges reachable in short windows', () => {
  const area = { width: 1084, height: 555 };
  const frame = { x: 140, y: 120, width: 700, height: 350 };
  assert.deepEqual(resizeWindow(frame, { width: 2500, height: 1500 }, area),
    { x: 140, y: 120, width: 944, height: 435 });
  assert.deepEqual(resizeWindow(frame, { width: 1, height: 1 }, area),
    { x: 140, y: 120, width: 420, height: 300 });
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

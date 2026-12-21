import type { DesktopAppWindowId } from '../data/portfolioApps';

export type WindowId = 'intro' | 'project-detail' | DesktopAppWindowId;

export type WorkArea = { width: number; height: number };
type Frame = WorkArea & { x: number; y: number };

export function clamp(value: number, min: number, max: number) {
  return Math.min(Math.max(value, min), max);
}

// Keep preferred dimensions separate so a smaller viewport never overwrites saved geometry.
export function fitWindow(frame: WorkArea & { x?: number; y?: number; maximized: boolean }, area: WorkArea): Frame {
  if (frame.maximized) return { x: 0, y: 0, ...area };
  const width = Math.min(frame.width, area.width);
  const height = Math.min(frame.height, area.height);
  const right = area.width - width;
  const bottom = area.height - height;
  return {
    width, height,
    x: clamp(frame.x ?? right / 2, 0, right),
    y: clamp(frame.y ?? bottom / 2, 0, bottom)
  };
}

export function resizeWindow(frame: Frame, size: WorkArea, area: WorkArea, id?: WindowId): Frame {
  const minHeight = id ? Math.min(300, WINDOW_DEFAULTS[id].height) : 300;
  return {
    x: frame.x, y: frame.y,
    width: clamp(size.width, 420, area.width - frame.x),
    height: clamp(size.height, minHeight, area.height - frame.y)
  };
}

export type WindowState = WorkArea & {
  id: WindowId;
  title: string;
  open: boolean;
  minimized: boolean;
  maximized: boolean;
  x?: number;
  y?: number;
  z: number;
};

const WINDOW_DEFAULTS: Record<WindowId, WorkArea & { title: string }> = {
  intro: { title: 'Welcome', width: 610, height: 400 },
  about: { title: 'About Me', width: 920, height: 560 },
  projects: { title: 'Projects', width: 780, height: 500 },
  'project-detail': { title: 'Project', width: 780, height: 500 },
  experience: { title: 'Experience', width: 980, height: 720 },
  resume: { title: 'Resume — Preview', width: 980, height: 740 },
  github: { title: 'GitHub', width: 640, height: 288 },
  linkedin: { title: 'LinkedIn', width: 640, height: 288 },
  rickroll: { title: 'Definitely Important.mov', width: 840, height: 600 },
  contact: { title: 'New Message', width: 720, height: 558 },
  'field-notes': { title: 'Field Notes', width: 1020, height: 760 }
};

// Leave the origin unset until a drag or resize. fitWindow then follows the workspace.
export function defaultFrame(id: WindowId) {
  return { ...WINDOW_DEFAULTS[id], x: undefined, y: undefined, maximized: false };
}

export function createWindowState(fieldNotesOpen: boolean) {
  const ids = Object.keys(WINDOW_DEFAULTS) as WindowId[];
  return Object.fromEntries(ids.map((id, index) => [
    id,
    {
      ...defaultFrame(id),
      id,
      open: id === 'field-notes' && fieldNotesOpen,
      minimized: false,
      z: 10 + index
    }
  ])) as Record<WindowId, WindowState>;
}

export function activeWindowId(windows: Record<WindowId, WindowState>) {
  let active: WindowState | undefined;
  for (const item of Object.values(windows)) {
    if (item.open && !item.minimized && (!active || item.z > active.z)) active = item;
  }
  return active?.id;
}

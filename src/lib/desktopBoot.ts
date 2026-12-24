// Local desktop startup. The portrait is the unmodified CSS background.
// The transparent overlay draws only inside the lenses on the original 90-cell grid.
export const bootTiming = { finishAt: 1060, closeRing: 180, hold: 55, fade: 225, limit: 4500 };

export function blinkAmount(ms: number): number {
  const t = ms - 225;
  if (t < 0 || t >= 168) return 0;
  if (t < 27) return .42;
  if (t < 55) return .75;
  if (t < 112) return 1;
  return t < 143 ? .68 : .28;
}

export function drawLenses(c: CanvasRenderingContext2D, ms: number) {
  const blink = blinkAmount(ms);
  const sweep = (ms - 480) / 540;
  if (!blink && (sweep <= 0 || sweep >= 1)) return;
  c.save();
  c.translate(-.017, .078);
  for (const x of [35, 51]) {
    c.save();
    c.translate(x, 0);
    // A stepped clip keeps the glint off the bridge, frames and cheeks.
    c.beginPath();
    c.moveTo(-.68, 35.14);
    c.lineTo(7.69, 35.14);
    c.lineTo(7.69, 39.34);
    c.lineTo(6.68, 39.34);
    c.lineTo(6.68, 40.34);
    c.lineTo(5.67, 40.34);
    c.lineTo(5.67, 41.44);
    c.lineTo(1.23, 41.44);
    c.lineTo(1.23, 40.34);
    c.lineTo(.22, 40.34);
    c.lineTo(.22, 39.34);
    c.lineTo(-.68, 39.34);
    c.closePath();
    c.clip();
    if (blink) {
      const y = 35.17 + blink * 2.42;
      c.fillStyle = '#8f553d';
      c.fillRect(.04, 35.16, 6.95, y - 35.14);
      c.fillStyle = '#a3664a';
      c.fillRect(.95, 35.16, 5.1, y - 35.23);
      c.fillStyle = '#7d4834';
      c.fillRect(.94, 35.18, 5.08, .41);
      c.fillStyle = '#150907';
      c.fillRect(.05, y - .08, 6.93, 1.03);
      c.fillStyle = '#070403';
      c.fillRect(.98, y - .01, 5.03, 1);
      if (blink > .8) {
        c.fillStyle = '#351913';
        c.fillRect(.07, y - .57, 1.02, .85);
        c.fillRect(6.01, y - .57, 1.02, .85);
        c.fillStyle = '#7b4531';
        c.fillRect(1.08, y + .95, 4.92, .55);
      }
    } else {
      const p = 29 + sweep * 35 - x;
      const light = c.createLinearGradient(p - 3, 37, p + 3, 39.65);
      light.addColorStop(0, '#ffffff00');
      light.addColorStop(.32, '#ffffff12');
      light.addColorStop(.55, '#ffffff68');
      light.addColorStop(.72, '#ffffff20');
      light.addColorStop(1, '#ffffff00');
      c.fillStyle = light;
      c.fillRect(-1, 35, 9, 7);
    }
    c.restore();
  }
  c.restore();
}

export function bootFrame(elapsed: number, readyAt: number | null) {
  const { finishAt, closeRing, hold, fade } = bootTiming;
  // An illustrative ring, never a percentage of network bytes.
  const waiting = (t: number) => .94 * (1 - Math.exp(-t / 594));
  const start = readyAt === null ? Infinity : Math.max(finishAt, readyAt);
  if (elapsed < start) return { progress: waiting(elapsed), opacity: 1 };
  const age = elapsed - start;
  const progress = 1 - (1 - waiting(start)) * Math.max(0, 1 - age / closeRing) ** 2;
  const f = Math.min(1, Math.max(0, (age - closeRing - hold) / fade));
  return { progress, opacity: 1 - f * f * (3 - 2 * f) };
}

async function decodeImage(img: HTMLImageElement, signal: AbortSignal) {
  if (typeof img.decode === 'function') return img.decode();
  if (!img.complete) await new Promise<void>(resolve => {
    const done = () => {
      img.removeEventListener('load', done);
      img.removeEventListener('error', done);
      signal.removeEventListener('abort', done);
      resolve();
    };
    img.addEventListener('load', done);
    img.addEventListener('error', done);
    signal.addEventListener('abort', done);
  });
  if (!img.naturalWidth) throw new Error('Desktop image unavailable');
}

async function decodeBackground(el: Element, signal: AbortSignal) {
  // Resolve the URL selected by the active stylesheet and reuse its image cache.
  const url = getComputedStyle(el).backgroundImage.match(/url\(["']?([^"')]+)["']?\)/)?.[1];
  if (!url) throw new Error('Desktop background unavailable');
  const img = new Image();
  img.src = url;
  await decodeImage(img, signal);
}

function homeIcons(desktop: HTMLElement, folderCount: number, tileCount: number) {
  const folders = desktop.querySelectorAll<HTMLImageElement>('.desktop-folders img');
  const tiles = desktop.querySelectorAll<HTMLImageElement>('.desktop-dock .dock-tile img');
  if (!folders.length || folders.length !== folderCount || !tiles.length || tiles.length !== tileCount) return;
  return [...folders, ...tiles];
}

function menuReady(desktop: HTMLElement) {
  // The menu uses local system fonts. Its clock initializes after the workspace is measured.
  const clock = desktop.querySelector<HTMLTimeElement>('.menu-bar .menu-right[datetime]');
  return !!clock?.offsetWidth && !!desktop.querySelector<HTMLElement>('.menu-bar .menu-name')?.offsetWidth;
}

export function startDesktopBoot(
  layer: HTMLDivElement, folderCount: number, tileCount: number, finish: () => void
) {
  const desktop = layer.closest<HTMLElement>('.desktop');
  const face = layer.querySelector<HTMLElement>('.boot-mark');
  const arc = layer.querySelector<SVGCircleElement>('.boot-arc');
  if (!desktop?.clientWidth || !face || !arc || document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      getComputedStyle(layer).visibility === 'hidden') {
    finish();
    return;
  }

  const ctx = face.querySelector('canvas')?.getContext('2d');
  const started = performance.now();
  const controller = new AbortController();
  const { signal } = controller;
  let readyAt: number | null = null;
  let portraitAt: number | null = null;
  let drawing = false;
  let raf = 0;
  let paint = 0;
  const timer = window.setTimeout(dismiss, bootTiming.limit);
  function cleanup() {
    if (signal.aborted) return;
    controller.abort();
    window.clearTimeout(timer);
    window.cancelAnimationFrame(raf);
    window.cancelAnimationFrame(paint);
  }
  function dismiss() {
    if (signal.aborted) return;
    cleanup();
    finish();
  }
  desktop.addEventListener('focusin', dismiss, { signal });
  window.addEventListener('keydown', dismiss, { signal, capture: true });
  window.addEventListener('pagehide', dismiss, { signal });
  document.addEventListener('visibilitychange', dismiss, { signal });
  layer.addEventListener('pointerdown', dismiss, { signal });
  layer.addEventListener('animationend', event => {
    if (event.target === layer && event.animationName === 'desktop-boot-release') dismiss();
  }, { signal });

  // The CSS images are already fetching. Decode them in parallel with the real
  // elements, never counting a temporarily empty or partial Dock as ready.
  const portrait = decodeBackground(face, signal).then(() => {
    if (signal.aborted) return;
    portraitAt = performance.now();
    layer.dataset.portrait = 'ready';
  }, () => {
    // Still show progress on a failed portrait, without painting detached eyes.
    if (!signal.aborted) layer.dataset.portrait = 'unavailable';
  });
  const backgrounds = Promise.allSettled([portrait, decodeBackground(desktop.querySelector('.desktop-surface') ?? desktop, signal)]);
  const awaitPaint = () => {
    if (signal.aborted) return;
    if (!menuReady(desktop)) {
      paint = window.requestAnimationFrame(awaitPaint);
      return;
    }
    // Leave a paint opportunity between the final decode and ring completion.
    paint = window.requestAnimationFrame(() => { readyAt = performance.now() - started; });
  };
  const prepareHome = () => {
    const icons = homeIcons(desktop, folderCount, tileCount);
    if (!icons) {
      paint = window.requestAnimationFrame(prepareHome);
      return;
    }
    // A failed image is settled, but it must not skip the other pending images.
    void Promise.allSettled([backgrounds, ...icons.map(img => decodeImage(img, signal))]).then(() => {
      if (!signal.aborted) paint = window.requestAnimationFrame(awaitPaint);
    });
  };
  prepareHome();

  const tick = (now: number) => {
    if (signal.aborted) return;
    const frame = bootFrame(Math.max(0, now - started), readyAt);
    if (frame.opacity <= 0) return dismiss();
    arc.style.strokeDashoffset = String(100 * (1 - frame.progress));
    layer.style.opacity = String(frame.opacity);
    const ms = portraitAt === null ? -1 : now - portraitAt;
    const active = (ms >= 225 && ms < 393) || (ms > 480 && ms < 1020);
    if (ctx && (drawing || active)) {
      ctx.setTransform(ctx.canvas.width / 90, 0, 0, ctx.canvas.height / 90, 0, 0);
      ctx.clearRect(0, 0, 90, 90);
      if (active) drawLenses(ctx, ms);
      drawing = active;
    }
    raf = window.requestAnimationFrame(tick);
  };
  raf = window.requestAnimationFrame(tick);
  return cleanup;
}

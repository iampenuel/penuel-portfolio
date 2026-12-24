const minmax = (lo: number, x: number, hi: number) => Math.max(lo, Math.min(x, hi));
export function metrics(w: number, h: number) {
  const scale = Math.min(
    minmax(0.92, Math.min(0.58 + w / 3400, 0.54 + h / 1780), 1.21),
    Math.max(0.88, (h - 74) / 505)
  );
  const q = (n: number) => Math.round(n * scale);
  const mini = h < 535,
    small = h < 645;
  const W = Math.min(Math.round(w - 38), q(438));
  const face = mini ? 0 : small ? q(65) : q(86),
    name = mini ? 20 : q(25),
    stamp = mini ? 0 : q(18);
  const head = mini ? name : face + q(small ? 8 : 12) + name + q(4) + stamp;
  const spacing = mini ? 13 : q(small ? 21 : 29);
  const pad = q(10),
    line = q(23),
    same = q(7),
    other = q(15),
    base = 2 * pad + line;
  const lane = 4 * base + 2 * line + 3 * same;
  const inputH = Math.max(46, q(52)),
    gap = mini ? 18 : q(small ? 28 : 36);
  const room = h - (mini ? 86 : small ? 72 : 100) - head - spacing - gap - inputH;
  const body = Math.max(40, Math.min(lane, room));
  const total = head + spacing + body + gap + inputH;
  const y = Math.round((h - total) / 2);
  return {
    scale,
    W,
    y,
    left: (w - W) / 2,
    total,
    face,
    head,
    name,
    stamp,
    spacing,
    body,
    base,
    line,
    pad,
    same,
    other,
    inputH,
    mini,
    inset: Math.min(q(19), Math.max(7, Math.floor((W - 356) / 2))),
    font: Math.max(16, Math.round(scale * 17.5 * 2) / 2),
    px: q(16)
  };
}
// Anchor the pointer to the artwork itself. The labels and hit areas stay put.
export const liftFor = (size: number) => Math.min(10, Math.round(size * 0.195));
const grow = 1.245;
export function pointTo(
  a: Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom' | 'width'>,
  w: number,
  h: number,
  W: number,
  H: number,
  kind: 'dock' | 'folder',
  still: boolean
) {
  const cx = (a.left + a.right) / 2,
    cy = (a.top + a.bottom) / 2;
  let x = a.right + 24,
    y = cy - h / 2,
    side = 'left';
  const pad = 12;
  const lowerLimit = kind === 'folder' ? (H <= 710 ? 38 : 43) : 10;
  if (kind === 'dock') {
    const extra = still ? 0 : liftFor(a.width) + (grow - 1) * a.width;
    side = 'bottom';
    x = cx - w / 2;
    y = a.top - extra - h - 25;
  } else if (x + w > W - pad) {
    x = cx - w / 2;
    if (a.top - h - 20 >= lowerLimit) {
      side = 'bottom';
      y = a.top - h - 20;
    } else {
      side = 'top';
      y = a.bottom + 20;
    }
  }
  x = Math.round(minmax(pad, x, W - w - pad));
  y = Math.round(minmax(Math.min(lowerLimit, H - h - 10), y, H - h - 10));
  const anchor = side === 'left' ? minmax(31, cy - y, h - 31) : minmax(31, cx - x, w - 31);
  return { x, y, side, anchor };
}
// One continuous silhouette for the glass and its curved tip, including the rim.
export function silhouette(w: number, h: number, side: string, p: number) {
  const l = 12,
    r = l + w,
    t = 12,
    b = t + h,
    R = 19,
    k = 8.5,
    P = p + l;
  const path = [`M ${l + R} ${t}`];
  if (side === 'top') {
    path.push(`H ${P - 14} C ${P - 7} ${t} ${P - 4} 1 ${P} 1 C ${P + 4} 1 ${P + 7} ${t} ${P + 14} ${t}`);
  }
  path.push(
    `H ${r - R} C ${r - k} ${t} ${r} ${t + k} ${r} ${t + R}`,
    `V ${b - R} C ${r} ${b - k} ${r - k} ${b} ${r - R} ${b}`
  );
  if (side === 'bottom') {
    path.push(
      `H ${P + 14} C ${P + 7} ${b} ${P + 4} ${b + 11} ${P} ${b + 11}`,
      `C ${P - 4} ${b + 11} ${P - 7} ${b} ${P - 14} ${b}`
    );
  }
  path.push(`H ${l + R} C ${l + k} ${b} ${l} ${b - k} ${l} ${b - R}`);
  if (side === 'left') {
    path.push(`V ${P + 14} C ${l} ${P + 7} 1 ${P + 4} 1 ${P} C 1 ${P - 4} ${l} ${P - 7} ${l} ${P - 14}`);
  }
  path.push(`V ${t + R} C ${l} ${t + k} ${l + k} ${t} ${l + R} ${t} Z`);
  return path.join(' ');
}

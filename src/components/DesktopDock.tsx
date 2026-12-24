import { Fragment, type Ref, useState } from 'react';
import { portfolioApps, type DesktopAppWindowId, type PortfolioAppId } from '../data/portfolioApps';

// Source-pixel bounds of the visible tiles inside the existing padded PNGs.
// Scale uniformly and center each tile without duplicating the assets.
const frames: Record<PortfolioAppId, [left: number, top: number, width: number, height: number, sourceWidth: number]> = {
  projects: [157, 151, 940, 937, 1254],
  'about-me': [150, 145, 952, 927, 1254],
  experience: [141, 142, 970, 948, 1254],
  resume: [184, 176, 883, 880, 1254],
  'field-notes': [147, 141, 955, 942, 1254],
  contact: [15, 29, 192, 192, 220],
  github: [145, 139, 960, 946, 1254],
  linkedin: [172, 170, 909, 906, 1254],
  'definitely-important': [167, 164, 917, 914, 1254]
};

function iconStyle(id: PortfolioAppId) {
  const [left, top, width, height, sourceWidth] = frames[id];
  const scale = 100 / Math.max(width, height);
  return {
    width: sourceWidth * scale + '%',
    left: 50 - (left + width / 2) * scale + '%',
    top: 50 - (top + height / 2) * scale + '%'
  };
}

type DockProps = {
  windows: Record<DesktopAppWindowId, { open: boolean; minimized: boolean }>;
  active?: string;
  contactRef: Ref<HTMLButtonElement>;
  touring: boolean;
  onOpen: (id: DesktopAppWindowId, opener: HTMLButtonElement) => void;
};

export function DesktopDock({ windows, active, contactRef, touring, onOpen }: DockProps) {
  const [tooltip, setTooltip] = useState<PortfolioAppId | null>(null);
  return (
    <nav className="desktop-dock" aria-label="Dock" onKeyDown={(event) => {
      if (event.key === 'Escape' && tooltip) {
        event.stopPropagation();
        setTooltip(null);
      }
    }}>
      {portfolioApps.map(({ id, label, icon, desktop: { windowId } }) => {
        const { open, minimized } = windows[windowId];
        const status = !open ? 'Closed' : minimized ? 'Minimized' : active === windowId ? 'Active' : 'Open';
        return (
          <Fragment key={id}>
            {(id === 'github' || id === 'definitely-important') && <span className="dock-divider" aria-hidden="true" />}
            <button
              ref={id === 'contact' ? contactRef : undefined}
              aria-label={label}
              aria-describedby={`dock-status-${id}`}
              aria-haspopup="dialog"
              aria-current={active === windowId || undefined}
              data-app={windowId}
              data-open={open}
              onPointerEnter={() => setTooltip(id)}
              onPointerLeave={() => setTooltip(null)}
              onFocus={() => setTooltip(id)}
              onBlur={() => setTooltip(null)}
              onClick={(event) => { setTooltip(null); onOpen(windowId, event.currentTarget); }}
            >
              <span className="dock-tile"><img src={icon.src} style={iconStyle(id)} draggable={false} alt="" /></span>
              <span className="sr-only" id={`dock-status-${id}`}>{status}</span>
              {!touring && tooltip === id && <span className="dock-label" aria-hidden="true">{label}</span>}
            </button>
          </Fragment>
        );
      })}
    </nav>
  );
}

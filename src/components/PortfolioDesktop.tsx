import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { projects, type Project } from '../data/projects';
import { AboutWindow, ProjectDetailWindow, ExperienceWindow } from './PortfolioContent';
import { DesktopWidgets } from './DesktopWidgets';
import { desktopTime } from '../lib/desktopTime';
import { DesktopDock } from './DesktopDock';
import {
  activeWindowId, clamp, createWindowState, fitWindow, resizeWindow,
  type WindowId, type WindowState, type WorkArea
} from '../lib/desktopWindows';
import { verseForDate } from '../data/verses';
import { fieldNotePath, isFieldNotesRoute, type PortfolioRoute } from '../lib/portfolioRoutes';
import { ContactWindow } from './ContactWindow';
import { FieldNotesWindow } from './FieldNotesWindow';
import { RickrollPlayer } from './RickrollPlayer';

type PortfolioDesktopProps = {
  route: PortfolioRoute;
  onNavigate: (pathname: string) => void;
};

const ESV_COPYRIGHT_NOTICE = 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. ESV Text Edition: 2025. The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. The ESV may not be translated in whole or in part into any other language. Used by permission. All rights reserved.';

function useClock(active: boolean) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (!active) return;
    let timer: number;
    const sync = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const next = new Date();
      setNow(next);
      timer = window.setTimeout(sync, 60_000 - next.getTime() % 60_000);
    };
    sync();
    window.addEventListener('focus', sync);
    window.addEventListener('pageshow', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', sync);
      window.removeEventListener('pageshow', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [active]);
  return now;
}

function useReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const updatePreference = () => setReducedMotion(media.matches);
    updatePreference();
    media.addEventListener('change', updatePreference);
    return () => media.removeEventListener('change', updatePreference);
  }, []);
  return reducedMotion;
}

function useTyping(text: string, reducedMotion: boolean, speed = 28) {
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (reducedMotion) {
      setTyped(text);
      return;
    }
    setTyped('');
    let i = 0;
    const timer = window.setInterval(() => {
      i += 1;
      setTyped(text.slice(0, i));
      if (i >= text.length) window.clearInterval(timer);
    }, speed);
    return () => window.clearInterval(timer);
  }, [text, reducedMotion, speed]);
  return typed;
}

function TrafficLights({ maximized, onClose, onMinimize, onMaximize }: { maximized: boolean; onClose: () => void; onMinimize: () => void; onMaximize: () => void }) {
  return (
    <div className="traffic-lights" aria-label="Window controls">
      <button className="traffic red" aria-label="Close window" onClick={onClose} />
      <button className="traffic yellow" aria-label="Minimize window" onClick={onMinimize} />
      <button className="traffic green" aria-label={maximized ? 'Restore window' : 'Maximize window'} onClick={onMaximize} />
    </div>
  );
}

function MacWindow({
  state,
  active,
  onFocus,
  onClose,
  onMinimize,
  onMaximize,
  onMove,
  onResize,
  area,
  children
}: {
  state: WindowState;
  active: boolean;
  onFocus: () => void;
  onClose: () => void;
  onMinimize: () => void;
  onMaximize: () => void;
  onMove: (x: number, y: number) => void;
  onResize: (width: number, height: number) => void;
  area: WorkArea;
  children: React.ReactNode;
}) {
  const dragRef = useRef<{ startX: number; startY: number; x: number; y: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; width: number; height: number } | null>(null);

  if (!state.open) return null;
  const frame = fitWindow(state, area);

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (state.maximized || event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button, a, input')) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startY: event.clientY, x: frame.x, y: frame.y };
  };

  const drag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    onMove(
      clamp(dragRef.current.x + event.clientX - dragRef.current.startX, 0, area.width - frame.width),
      clamp(dragRef.current.y + event.clientY - dragRef.current.startY, 0, area.height - frame.height)
    );
  };

  const endDrag = () => { dragRef.current = null; };

  const beginResize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (state.maximized || event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeRef.current = { startX: event.clientX, startY: event.clientY, width: frame.width, height: frame.height };
  };

  const resize = (event: React.PointerEvent<HTMLButtonElement>) => {
    if (!resizeRef.current) return;
    onResize(
      resizeRef.current.width + event.clientX - resizeRef.current.startX,
      resizeRef.current.height + event.clientY - resizeRef.current.startY
    );
  };

  return (
    <section
      className={`mac-window ${active ? 'active' : ''} ${state.maximized ? 'maximized' : ''}`}
      style={{ left: frame.x, top: frame.y, width: frame.width, height: frame.height, zIndex: state.z }}
      tabIndex={-1}
      data-window={state.id}
      onFocusCapture={onFocus}
      role="dialog"
      aria-label={state.title}
      hidden={state.minimized}
      onPointerDownCapture={onFocus}
      onKeyDown={(event) => {
        if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey || state.id !== 'contact') return;
        const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="alertdialog"] button');
        if (!buttons.length) return;
        event.preventDefault();
        buttons[document.activeElement === buttons[0] ? 1 : 0]?.focus();
      }}
    >
      <header className="window-titlebar" onPointerDown={beginDrag} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag}>
        <TrafficLights maximized={state.maximized} onClose={onClose} onMinimize={onMinimize} onMaximize={onMaximize} />
        <strong>{state.title}</strong>
        {state.id === 'project-detail' && (
          <button className="project-back" onClick={onClose} aria-label="Back to Projects">‹ Projects</button>
        )}
      </header>
      <div className="window-body">{children}</div>
      {!state.maximized && (
        <button
          className="resize-handle"
          aria-label="Resize window"
          onKeyDown={(event) => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            onResize(
              frame.width + (event.key === 'ArrowRight' ? 16 : event.key === 'ArrowLeft' ? -16 : 0),
              frame.height + (event.key === 'ArrowDown' ? 16 : event.key === 'ArrowUp' ? -16 : 0)
            );
          }}
          onPointerDown={beginResize}
          onPointerMove={resize}
          onPointerUp={() => { resizeRef.current = null; }}
          onPointerCancel={() => { resizeRef.current = null; }}
        />
      )}
    </section>
  );
}

function IntroWindow({ reducedMotion, onEnter }: { reducedMotion: boolean; onEnter: () => void }) {
  const copy = 'Welcome to my desktop. I’m Penuel (pronounced “peh-new-ehl”). My work, experience, and a few surprises are a click away in the Dock.';
  const typed = useTyping(copy, reducedMotion, 19);
  return (
    <div className="intro-content">
      <span className="eyebrow">WELCOME TO MY DESKTOP</span>
      <h1>Penuel Stanley-Zebulon</h1>
      <p className="typing-copy">{typed}<span className="typing-caret" aria-hidden="true">|</span></p>
      <p className="interaction-tip">Open <strong>Projects</strong> to explore my work, or choose any app in the Dock.</p>
      <button className="primary-button" onClick={onEnter}>Let’s explore</button>
    </div>
  );
}


const finderIcons = {
  folder: 'M2 5h7l2 2h11v12H2z M2 10h20',
  all: 'M3 8h18v12H3z M5 5h14 M7 2h10',
  back: 'M15 5l-7 7 7 7',
  forward: 'M9 5l7 7-7 7',
  grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6'
};

function FinderIcon({ name }: { name: keyof typeof finderIcons }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={finderIcons[name]} />
    </svg>
  );
}

function ProjectsWindow({ onOpenProject }: { onOpenProject: (project: Project, opener: HTMLElement) => void }) {
  const [query, setQuery] = useState('');
  const [view, setView] = useState<'grid' | 'list'>('grid');
  const groups: Array<'All Projects' | Project['folderGroup']> = ['All Projects', 'AI Agents', 'Data Engineering', 'Healthcare Workflow', 'Medical Imaging', 'Biosignals'];
  const [navigation, setNavigation] = useState<{ history: Array<'All Projects' | Project['folderGroup']>; index: number }>({
    history: ['All Projects'],
    index: 0
  });
  const group = navigation.history[navigation.index];
  const visible = projects.filter((project) => {
    const matchesGroup = group === 'All Projects'
      || project.folderGroup === group
      || project.additionalFolderGroups?.includes(group) === true;
    const haystack = `${project.name} ${project.category} ${project.tagline}`.toLowerCase();
    return matchesGroup && haystack.includes(query.toLowerCase());
  });
  const chooseGroup = (nextGroup: 'All Projects' | Project['folderGroup']) => {
    setNavigation((current) => {
      if (current.history[current.index] === nextGroup) return current;
      const history = [...current.history.slice(0, current.index + 1), nextGroup];
      return { history, index: history.length - 1 };
    });
  };

  const navigateHistory = (direction: -1 | 1) => {
    setNavigation((current) => ({ ...current, index: current.index + direction }));
  };

  return (
    <div className="finder-shell">
      <aside className="finder-sidebar">
        <div className="sidebar-heading">Collections</div>
        {groups.map((item) => (
          <button aria-pressed={group === item} className={group === item ? 'active' : ''} key={item} onClick={() => chooseGroup(item)}>
            <FinderIcon name={item === 'All Projects' ? 'all' : 'folder'} />{item}
          </button>
        ))}
      </aside>
      <div className="finder-main">
        <div className="finder-toolbar">
          <div className="toolbar-nav" aria-label="Project navigation">
            <button aria-label="Back" disabled={navigation.index === 0} onClick={() => navigateHistory(-1)}><FinderIcon name="back" /></button>
            <button aria-label="Forward" disabled={navigation.index === navigation.history.length - 1} onClick={() => navigateHistory(1)}><FinderIcon name="forward" /></button>
          </div>
          <h2>{group}</h2>
          <div className="finder-spacer" />
          <div className="view-toggle" aria-label="Project view">
            {(['grid', 'list'] as const).map((mode) => (
              <button key={mode} aria-label={mode === 'grid' ? 'Grid view' : 'List view'}
                aria-pressed={view === mode} onClick={() => setView(mode)}>
                <FinderIcon name={mode} />
              </button>
            ))}
          </div>
          <label className="finder-search">
            <FinderIcon name="search" />
            <input type="search" aria-label="Search projects" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search" />
          </label>
        </div>
        <label className="mobile-project-filter">
          <span>Filter projects</span>
          <select value={group} onChange={(event) => chooseGroup(event.target.value as 'All Projects' | Project['folderGroup'])}>
            {groups.map((item) => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <div className={`project-browser ${view}`}>
          {visible.map((project) => (
            <button className="project-folder" key={project.id}
              onClick={(event) => onOpenProject(project, event.currentTarget)}>
              <img src="/assets/folder.png" draggable={false} alt="" />
              <span className="project-name">{project.name}</span>
              <span className="project-category">{view === 'list' ? project.category : project.folderGroup}</span>
            </button>
          ))}
          {!visible.length && (
            <div className="finder-empty">
              <strong>No matching projects</strong>
              <button className="secondary-button compact" onClick={() => { setQuery(''); chooseGroup('All Projects'); }}>
                Show all projects
              </button>
            </div>
          )}
        </div>
        <footer className="finder-status" role="status">{visible.length} {visible.length === 1 ? 'project' : 'projects'}</footer>
      </div>
    </div>
  );
}

function ResumeWindow() {
  return (
    <div className="resume-shell">
      <div className="resume-toolbar">
        <div><strong>Penuel_Stanley-Zebulon_Resume.pdf</strong><span>1 page</span></div>
        <a className="primary-button compact" href="/resume/Penuel_Stanley-Zebulon_Resume.pdf" download>Download PDF</a>
      </div>
      <object aria-label="Resume PDF preview" className="resume-object" data="/resume/Penuel_Stanley-Zebulon_Resume.pdf" type="application/pdf">
        <img src="/assets/resume-preview.png" alt="Preview of Penuel Stanley-Zebulon's resume" />
      </object>
    </div>
  );
}

function SocialProfile({ kind }: { kind: 'github' | 'linkedin' }) {
  const isGitHub = kind === 'github';
  return (
    <div className="social-profile">
      <img src={isGitHub ? '/assets/github-profile.png' : '/assets/photos/formal-closeup.webp'} alt="Penuel Stanley-Zebulon" />
      <div className="social-copy">
        <span className="eyebrow">{isGitHub ? 'GITHUB PROFILE' : 'LINKEDIN PROFILE'}</span>
        <h2>Penuel Stanley-Zebulon</h2>
        <p>{isGitHub ? '@iampenuel · Healthcare AI, multimodal agents, data systems, medical imaging, and responsible product engineering.' : 'AI at Penn State · Healthcare AI · Human-centered AI systems · AWS AI/ML Scholar · SAP Certified.'}</p>
        <a className="primary-button" href={isGitHub ? 'https://github.com/iampenuel' : 'https://www.linkedin.com/in/penuel-stanley-zebulon/'} target="_blank" rel="noreferrer">
          Open {isGitHub ? 'GitHub' : 'LinkedIn'}
        </a>
      </div>
    </div>
  );
}

export default function PortfolioDesktop({ route, onNavigate }: PortfolioDesktopProps) {
  const fieldNotesOpen = isFieldNotesRoute(route);
  const workspace = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const openers = useRef<Partial<Record<WindowId, HTMLElement>>>({});
  const focusAfterUpdate = useRef<WindowId | HTMLElement | null>(null);
  const [area, setArea] = useState<WorkArea>({ width: 0, height: 0 });
  const [backgrounded, setBackgrounded] = useState(false);
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);
  const zCounter = useRef(20);
  const [windows, setWindows] = useState<Record<WindowId, WindowState>>(() => createWindowState(fieldNotesOpen));
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [windowMenuOpen, setWindowMenuOpen] = useState(false);
  const [scriptureAttributionOpen, setScriptureAttributionOpen] = useState(false);
  const [contactCloseRequest, setContactCloseRequest] = useState(0);
  const scriptureAttributionDialogRef = useRef<HTMLDialogElement>(null);
  const scriptureAttributionTriggerRef = useRef<HTMLButtonElement>(null);
  const [twentyFourHour, setTwentyFourHour] = useState(false);
  const toggleTime = () => setTwentyFourHour((current) => !current);
  const now = useClock(area.width > 0);
  const clock = useMemo(() => now && desktopTime(now, twentyFourHour), [now, twentyFourHour]);
  const [showSplash, setShowSplash] = useState(!fieldNotesOpen);
  const reducedMotion = useReducedMotion();

  useLayoutEffect(() => {
    const element = workspace.current!;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = element;
      if (!width) setShowSplash(false);
      setArea((current) => current.width === width && current.height === height ? current : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    const visibility = () => setBackgrounded(document.hidden);
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);

  useLayoutEffect(() => {
    const target = focusAfterUpdate.current;
    focusAfterUpdate.current = null;
    if (!target || !workspace.current?.clientWidth) return;
    const element = typeof target === 'string'
      ? workspace.current.querySelector<HTMLElement>(`[data-window="${target}"]`)
      : target;
    element?.focus({ preventScroll: true });
  });

  useEffect(() => {
    const z = ++zCounter.current;
    setWindows((current) => ({
      ...current,
      'field-notes': {
        ...current['field-notes'],
        open: fieldNotesOpen, z,
        minimized: false
      }
    }));
  }, [fieldNotesOpen, route.fieldNoteSlug]);

  useEffect(() => {
    const dialog = scriptureAttributionDialogRef.current;
    if (!dialog) return;
    if (scriptureAttributionOpen && !dialog.open) dialog.showModal();
    if (!scriptureAttributionOpen && dialog.open) dialog.close();
  }, [scriptureAttributionOpen]);

  const verse = useMemo(() => now ? verseForDate(now) : null, [now]);
  const activeWindow = activeWindowId(windows);

  const updateWindow = (id: WindowId, patch: Partial<WindowState>) => {
    setWindows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  };

  const dismissMenus = () => {
    setContextMenu(null);
    setWindowMenuOpen(false);
  };

  const focusWindow = (id: WindowId) => {
    if (activeWindow !== id) updateWindow(id, { z: ++zCounter.current });
  };

  const dockButton = (id: WindowId) =>
    workspace.current?.parentElement?.querySelector<HTMLButtonElement>(`[data-app="${id}"]`);

  const openWindow = (id: WindowId, opener?: HTMLElement) => {
    if (opener) openers.current[id] = opener;
    focusAfterUpdate.current = id;
    updateWindow(id, { open: true, minimized: false, z: ++zCounter.current });
    dismissMenus();
    if (id === 'field-notes' && !fieldNotesOpen) onNavigate(fieldNotePath());
  };

  const openProject = (project: Project, opener: HTMLElement) => {
    setSelectedProject(project);
    updateWindow('project-detail', { title: project.name, x: undefined, y: undefined });
    openWindow('project-detail', opener);
  };

  const closeWindow = (id: WindowId) => {
    updateWindow(id, { open: false, minimized: false });
    const opener = openers.current[id];
    delete openers.current[id];
    focusAfterUpdate.current = opener?.isConnected ? opener : dockButton(id) ?? menuTrigger.current;
    if (id === 'project-detail' && !windows.projects.open) focusAfterUpdate.current = dockButton('projects') ?? null;
    if (id === 'project-detail' && windows.projects.open) {
      updateWindow('projects', { minimized: false, z: ++zCounter.current });
      if (!opener?.isConnected) focusAfterUpdate.current = 'projects';
    }
    if (id === 'field-notes' && fieldNotesOpen) onNavigate('/');
  };

  const minimizeWindow = (id: WindowId) => {
    updateWindow(id, { minimized: true });
    focusAfterUpdate.current = dockButton(id) ?? menuTrigger.current;
  };
  const maximizeWindow = (id: WindowId) => updateWindow(id, { maximized: !windows[id].maximized });

  const resetDesktop = () => {
    dismissMenus();
    setSelectedProject(null);
    const defaults = createWindowState(false);
    if (windows.contact.open) {
      defaults.contact.open = true;
      setContactCloseRequest((current) => current + 1);
    }
    setWindows(defaults);
    if (fieldNotesOpen) onNavigate('/');
  };

  const selectFieldNote = (slug: string) => {
    onNavigate(fieldNotePath(slug));
  };

  const showFieldNotesIndex = () => {
    onNavigate(fieldNotePath());
  };

  const dismissOutsideMenus = (event: React.SyntheticEvent) => {
    if (!contextMenu && !windowMenuOpen) return;
    if (!(event.target as Element).closest('.window-menu, .context-menu, [aria-controls="window-menu"]')) dismissMenus();
  };

  const handleContextMenu = (event: React.MouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('button, a, .mac-window, dialog, .verse-widget')) return;
    event.preventDefault();
    setWindowMenuOpen(false);
    setContextMenu({ x: clamp(event.clientX, 8, window.innerWidth - 230), y: clamp(event.clientY, 38, window.innerHeight - 260) });
  };

  const handleEscape = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || scriptureAttributionOpen) return;
    if (windowMenuOpen || contextMenu) {
      dismissMenus();
      if (windowMenuOpen) menuTrigger.current?.focus();
    } else if (activeWindow === 'rickroll') closeWindow('rickroll');
  };

  return (
    <main className="desktop" onKeyDown={handleEscape} onContextMenu={handleContextMenu}
      onFocus={dismissOutsideMenus} onPointerDown={dismissOutsideMenus}
    >
      {showSplash && (
        <div className="boot-screen" aria-hidden="true" onAnimationEnd={(event) => {
          if (event.currentTarget === event.target) setShowSplash(false);
        }}>
          <div className="boot-mark" />
          <div className="boot-progress"><span /></div>
        </div>
      )}
      <header className="menu-bar">
        <div className="menu-left">
          <button className="menu-name" onClick={(event) => openWindow('intro', event.currentTarget)}>Penuel</button>
          <button onClick={(event) => openWindow('projects', event.currentTarget)}>Projects</button>
          <button onClick={(event) => openWindow('about', event.currentTarget)}>About</button>
          <button ref={menuTrigger} aria-controls="window-menu" aria-expanded={windowMenuOpen}
            onClick={(event) => { event.currentTarget.focus(); setContextMenu(null); setWindowMenuOpen(!windowMenuOpen); }}>Window</button>
          {windowMenuOpen && (
            <div className="window-menu" id="window-menu">
              <button onClick={() => { toggleTime(); dismissMenus(); menuTrigger.current?.focus(); }}>
                Use {twentyFourHour ? 12 : 24}-hour clock
              </button>
              <strong>Open windows</strong>
              {Object.values(windows).filter((item) => item.open).map((item) => (
                <button key={item.id} onClick={() => openWindow(item.id)}>
                  <span aria-label={item.minimized ? 'Minimized' : 'Open'}>{item.minimized ? '▭' : '●'}</span>{item.title}
                </button>
              ))}
              {!Object.values(windows).some((item) => item.open) && <p>No open windows</p>}
            </div>
          )}
          <button className="contact-menu-trigger" onClick={(event) => openWindow('contact', event.currentTarget)}>Contact</button>
        </div>
        <time className="menu-right" dateTime={now?.toISOString()}>
          <span>{clock?.date ?? '—'}</span>
          <span>{clock?.menu ?? '—'}</span>
        </time>
      </header>

      <section className="desktop-area" aria-label="Penuel's portfolio desktop">
        {!!area.width && now && clock && (
          <DesktopWidgets now={now} clock={clock} twentyFourHour={twentyFourHour} toggleTime={toggleTime} />
        )}
        <aside className="verse-widget" aria-label={verse ? `Verse of the day: ${verse.reference}` : 'Verse of the day'} aria-busy={!verse}>
          <div className="verse-top">
            <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20">
              <g fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.75">
                <circle cx="12" cy="12" r="5.05" />
                <path d="M12 1.3V4 M12 20v2.7 M1.3 12H4 M20 12h2.7 M4.43 4.43l1.91 1.91 M17.66 17.66l1.91 1.91 M4.43 19.57l1.91-1.91 M17.66 6.34l1.91-1.91" />
              </g>
            </svg>
            <strong>Verse of the Day</strong>
            <span>{verse?.reference ?? '—'}</span>
          </div>
          <p>{verse?.excerpt ?? ''}</p>
          <div className="verse-footer">
            <span className="verse-note">Daily rotation</span>
            <button
              ref={scriptureAttributionTriggerRef}
              className="verse-attribution-trigger"
              type="button"
              aria-haspopup="dialog"
              aria-controls="esv-scripture-attribution"
              aria-label="ESV Scripture attribution"
              onClick={() => setScriptureAttributionOpen(true)}
            >
              ESV attribution
              <svg aria-hidden="true" width="14" height="14" viewBox="0 0 20 20">
                <circle cx="10" cy="10" r="8.3" stroke="currentColor" strokeWidth="1.4" fill="none" />
                <circle cx="10" cy="6" r="1.15" fill="currentColor" />
                <path d="M10 9v5" stroke="currentColor" strokeLinecap="round" strokeWidth="1.8" />
              </svg>
            </button>
          </div>
        </aside>

        <dialog
          ref={scriptureAttributionDialogRef}
          id="esv-scripture-attribution"
          className="esv-attribution-dialog"
          aria-labelledby="esv-attribution-title"
          onCancel={(event) => {
            event.preventDefault();
            setScriptureAttributionOpen(false);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              setScriptureAttributionOpen(false);
            }
          }}
          onClose={() => {
            setScriptureAttributionOpen(false);
            scriptureAttributionTriggerRef.current?.focus();
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="esv-attribution-panel">
            <span className="eyebrow">SCRIPTURE ATTRIBUTION</span>
            <h2 id="esv-attribution-title">English Standard Version</h2>
            <p>{ESV_COPYRIGHT_NOTICE}</p>
            <button className="secondary-button compact" type="button" autoFocus onClick={() => setScriptureAttributionOpen(false)}>Close</button>
          </div>
        </dialog>

        <div className="desktop-workspace" ref={workspace}>
          {(Object.keys(windows) as WindowId[]).map((id) => (
            <MacWindow
              key={id}
              state={windows[id]}
              active={activeWindow === id}
              onFocus={() => focusWindow(id)}
              onClose={() => id === 'contact' ? setContactCloseRequest((current) => current + 1) : closeWindow(id)}
              onMinimize={() => minimizeWindow(id)}
              onMaximize={() => maximizeWindow(id)}
              onMove={(x, y) => updateWindow(id, { x, y })}
              onResize={(width, height) => updateWindow(id, resizeWindow(fitWindow(windows[id], area), { width, height }, area))}
              area={area}
            >
              {id === 'intro' && <IntroWindow reducedMotion={reducedMotion} onEnter={() => closeWindow('intro')} />}
              {id === 'about' && (
                <div className="desktop-about">
                  <AboutWindow onContact={() => openWindow('contact', workspace.current?.querySelector<HTMLElement>('.about-actions button') ?? undefined)} />
                  <figure>
                    <img src="/assets/photos/formal-full.webp" alt="Penuel standing with arms crossed" />
                    <img src="/assets/photos/event-fun.webp" alt="Penuel enjoying an event" />
                    <figcaption>Building with purpose.</figcaption>
                  </figure>
                </div>
              )}
              {id === 'projects' && <ProjectsWindow onOpenProject={openProject} />}
              {id === 'project-detail' && <ProjectDetailWindow key={selectedProject?.id} project={selectedProject} />}
              {id === 'experience' && <ExperienceWindow />}
              {id === 'resume' && <ResumeWindow />}
              {id === 'github' && <SocialProfile kind="github" />}
              {id === 'linkedin' && <SocialProfile kind="linkedin" />}
              {id === 'field-notes' && (
                <FieldNotesWindow
                  selectedSlug={route.fieldNoteSlug}
                  onSelectNote={selectFieldNote}
                  onBackToIndex={showFieldNotesIndex}
                />
              )}
              {id === 'contact' && (
                <ContactWindow
                  closeRequest={contactCloseRequest}
                  minimized={windows.contact.minimized}
                  onClose={() => closeWindow('contact')}
                />
              )}
              {id === 'rickroll' && (
                <RickrollPlayer
                  minimized={activeWindow !== 'rickroll' || backgrounded || !area.width}
                  reducedMotion={reducedMotion}
                  onClose={() => closeWindow('rickroll')}
                />
              )}
            </MacWindow>
          ))}
        </div>
        <DesktopDock windows={windows} active={activeWindow} onOpen={openWindow} />

        {contextMenu && (
          <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={dismissMenus}>
            <button autoFocus onClick={() => openWindow('about')}>About This Portfolio</button>
            <button onClick={() => openWindow('projects')}>Open Projects</button>
            <button onClick={() => openWindow('resume')}>Preview Resume</button>
            <button onClick={() => openWindow('rickroll')}>Open Definitely Important</button>
            <a href="/resume/Penuel_Stanley-Zebulon_Resume.pdf" download>Download Resume</a>
            <hr />
            <button onClick={resetDesktop}>Reset Desktop</button>
          </div>
        )}

        <p className="copyright-signature" suppressHydrationWarning>
          © {now?.getFullYear() ?? new Date().getFullYear()} <span>Penuel Stanley-Zebulon</span>
        </p>
      </section>
    </main>
  );
}

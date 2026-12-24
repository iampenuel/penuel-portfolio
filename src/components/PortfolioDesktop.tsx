import { Component, type ReactNode, lazy, Suspense, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import { projects, type Project } from '../data/projects';
import { portfolioAppById, portfolioApps } from '../data/portfolioApps';
import { ProjectDetailWindow, ExperienceWindow } from './PortfolioContent';
import { desktopTime, watchDesktopClock } from '../lib/desktopTime';
import { startDesktopBoot } from '../lib/desktopBoot';
import { browserVisit, type Visit } from '../lib/pixelMemory';
import { initialStack, prints, updateStack } from '../lib/desktopPhotos';
import { DesktopDock } from './DesktopDock';
import {
  activeWindowId, clamp, createWindowState, defaultFrame, fitWindow, resizeWindow,
  type WindowId, type WindowState, type WorkArea
} from '../lib/desktopWindows';
import { fieldNotePath, isFieldNotesRoute, type PortfolioRoute } from '../lib/portfolioRoutes';
import { ContactWindow } from './ContactWindow';
import { FieldNotesWindow } from './FieldNotesWindow';
import { RickrollPlayer } from './RickrollPlayer';
import type { IntroPhase } from './PixelIntro';

const PixelIntro = lazy(() => import('./PixelIntro'));

// A missing desktop chunk must never strand the visitor behind the frost.
class IntroBoundary extends Component<{ children: ReactNode; onError: () => void }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const DesktopVerse = lazy(() => import('./DesktopVerse'));
const desktopFolders = ['about-me', 'projects', 'experience', 'resume'] as const;

type PortfolioDesktopProps = {
  route: PortfolioRoute;
  onNavigate: (pathname: string) => void;
};

const ESV_COPYRIGHT_NOTICE = 'Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), © 2001 by Crossway, a publishing ministry of Good News Publishers. ESV Text Edition: 2025. The ESV text may not be quoted in any publication made available to the public by a Creative Commons license. The ESV may not be translated in whole or in part into any other language. Used by permission. All rights reserved.';

function useClock(active: boolean) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    if (active) return watchDesktopClock(setNow);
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

const latin = 'Caritas Christi urget nos.';
const scripture = '2 Corinthians 5:14';

function PrintImage({ src, className, position, fallback }: {
  src: string; className: string; position?: string; fallback?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback ? <span className={className + ' fallback'}>{fallback}</span> : null;
  return (
    <img className={className} src={src} alt="" draggable={false}
      style={{ objectPosition: position }} onError={() => setFailed(true)} />
  );
}

function PhotoStack() {
  const [{ index, back }, dispatch] = useReducer(updateStack, initialStack);
  const deck = useRef<HTMLButtonElement>(null);
  const current = prints[index];

  // The window itself has focus after restoring from the Dock.
  useEffect(() => {
    if (!back) return;
    const frame = deck.current?.closest<HTMLElement>('.mac-window');
    const returnToFront = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      event.preventDefault();
      event.stopPropagation();
      dispatch('return');
    };
    frame?.addEventListener('keydown', returnToFront);
    return () => frame?.removeEventListener('keydown', returnToFront);
  }, [back]);

  return (
    <div data-caritas="" onKeyDown={event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      event.stopPropagation();
      dispatch(event.key === 'ArrowRight' ? 1 : -1);
    }}>
      <button
        ref={deck} id="about-prints" className="deck" type="button" data-side={back ? 'back' : 'front'}
        aria-label={back ? 'Return to the photo' : 'Next photo'}
        aria-describedby="about-photo-status" aria-keyshortcuts="ArrowLeft ArrowRight"
        onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          dispatch('activate');
        }}
      >
        {prints.map((print, i) => (
          <span key={print.key} className="card" aria-hidden="true"
            data-print={print.key} data-depth={(i - index + prints.length) % prints.length}>
            <span className="leaf">
              <span className="surface front">
                <PrintImage className="photo" src={print.src} position={print.position} fallback="Photo unavailable" />
                <PrintImage className="frame" src={'/assets/prints/' + print.key + '.webp'} fallback={print.word} />
              </span>
              <span className="surface reverse">
                <PrintImage className="paper" src="/assets/prints/reverse.webp" />
                <span className="latin" lang="la">
                  <PrintImage className="ink" src="/assets/prints/inscription.webp" fallback={latin} />
                </span>
                <span className="dash" />
                <span className="meaning">The love of Christ<br />compels us.</span>
                <span className="reference">{scripture}</span>
              </span>
            </span>
          </span>
        ))}
      </button>
      <span className="dots" aria-hidden="true">
        {prints.map((print, i) => <i key={print.key} data-on={i === index} />)}
      </span>
      <button className="turn" type="button" aria-controls="about-prints" aria-expanded={back}
        aria-keyshortcuts="ArrowLeft ArrowRight" onClick={event => {
          event.currentTarget.focus({ preventScroll: true });
          dispatch('turn');
        }}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 2.8 2.7 6.1 6 9.45M3 6.1h9a5.3 5.3 0 1 1 0 10.6H8" /></svg>
        {back ? 'Back to photo' : 'Read in English'}
      </button>
      <span className="sr-only" id="about-photo-status" role="status" aria-atomic="true">
        {back
          ? <><span lang="la">{latin}</span> The love of Christ compels us. {scripture}</>
          : <>Photo {index + 1} of {prints.length}. {current.description} <span lang="la">{current.word}</span></>}
      </span>
    </div>
  );
}

function DesktopAbout({ onOpen }: {
  onOpen: (id: 'contact' | 'github' | 'linkedin', opener: HTMLButtonElement) => void;
}) {
  return (
    <div className="desktop-about">
      <div className="about-copy">
        <h2>Penuel Stanley-Zebulon</h2>
        <p>I started in Electrical Engineering before finding my way into Artificial Intelligence. I’ve always enjoyed understanding how things work, but I’m particularly interested in what technology can do for people.</p>
        <p>My interest in healthcare AI grew out of my first machine learning project, where my team and I worked on pediatric seizure detection. Since then, I’ve pursued independent research in neonatal brain imaging and built tools to help people better understand and navigate their healthcare.</p>
        <p>I’m currently studying Artificial Intelligence at Penn State Harrisburg, where I also serve as a learning assistant for AI 100, the course that introduced me to the field.</p>
        <p>My Christian faith is central to who I am and informs my approach to human-centered AI. I want to spend my career developing technology that respects human dignity and improves the quality of care people receive.</p>
        <p>Outside of my work, I enjoy reading, playing the piano, and going on long runs. I’m rarely without my Kindle or my Bible.</p>
        <div className="about-actions">
          <button className="primary-button" type="button" onClick={event => onOpen('contact', event.currentTarget)}>Email me</button>
          {(['github', 'linkedin'] as const).map(id => (
            <button key={id} className="about-profile-action" type="button" aria-haspopup="dialog"
              onClick={event => onOpen(id, event.currentTarget)}>
              {portfolioAppById[id].label}
            </button>
          ))}
        </div>
      </div>
      <PhotoStack />
    </div>
  );
}

// Keep public filenames stable while invalidating cached copies of the previous document.
const desktopResume = '/resume/Penuel_Stanley-Zebulon_Resume.pdf?v=bdfc6d74e1f1';

function ResumeWindow() {
  return (
    <div className="resume-shell">
      <div className="resume-toolbar">
        <div><strong>Penuel_Stanley-Zebulon_Resume.pdf</strong><span>1 page</span></div>
        <a className="primary-button compact" href={desktopResume} download>Download PDF</a>
      </div>
      <object aria-label="Resume PDF preview" className="resume-object" data={desktopResume} type="application/pdf">
        <img src="/assets/resume-preview.png?v=1a8c57de6dde" alt="Preview of Penuel Stanley-Zebulon's resume" />
      </object>
    </div>
  );
}

function SocialProfile({ kind }: { kind: 'github' | 'linkedin' }) {
  const isGitHub = kind === 'github';
  const app = portfolioAppById[kind];
  return (
    <div className="social-profile">
      <img src={isGitHub ? '/assets/github-profile.png' : '/assets/photos/formal-closeup.webp'} alt="Penuel Stanley-Zebulon" />
      <div className="social-copy">
        <h2>Penuel Stanley-Zebulon</h2>
        <p>{isGitHub ? '@iampenuel · Code and demos for my work in medical imaging, pediatric EEG and healthcare access.' : 'AI student at Penn State Harrisburg. I share updates on my healthcare AI research and presentations.'}</p>
        <a className="primary-button" href={app.externalUrl} target="_blank" rel="noopener noreferrer">
          Open {app.label}
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 10 10 2M3 2h7v7" />
          </svg>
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
  const [intro, setIntro] = useState<IntroPhase>(route.pathname === '/' ? 'boot' : 'off');
  const showSplash = intro === 'boot';
  const beginVisit = useRef<ReturnType<typeof browserVisit> | null>(null);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [bootDone, setBootDone] = useState(false);
  const manualReplay = useRef(false);
  const replay = useRef<HTMLButtonElement>(null);
  const folders = useRef<HTMLElement>(null);
  const contact = useRef<HTMLButtonElement>(null);
  const previousPath = useRef(route.pathname);
  const reducedMotion = useReducedMotion();
  const bootLayer = useRef<HTMLDivElement>(null);
  const desktopMeasured = area.width > 0;

  const returning = typeof intro === 'object' && 'greeting' in intro;
  const chatOpen = desktopMeasured && (showSplash || intro === 'chat' || returning);
  const touring = typeof intro === 'object' && 'outcome' in intro;
  const bypass = visit?.kind === 'return' && visit.greeting === null;
  const remember = intro === 'chat' && !manualReplay.current && visit?.kind === 'first' ? visit.remember : undefined;

  useLayoutEffect(() => {
    if (route.pathname !== previousPath.current) {
      previousPath.current = route.pathname;
      setIntro('off');
    }
  }, [route.pathname]);

  useLayoutEffect(() => {
    if (!chatOpen) return;
    function skip(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing || event.defaultPrevented || document.hidden) return;
      if (event.ctrlKey || event.metaKey || event.altKey || !workspace.current?.clientWidth) return;
      if (event.target !== document.body && !(event.target as Element).matches?.('.pixel-skip')) return;
      if (returning && workspace.current?.closest('.desktop')?.querySelector('.pixel-chat')) return;
      focusAfterUpdate.current = replay.current;
      event.preventDefault();
      remember?.('skipped');
      setIntro('off');
    }
    document.addEventListener('keydown', skip);
    return () => document.removeEventListener('keydown', skip);
  }, [chatOpen, remember, returning]);

  useLayoutEffect(() => {
    if (!showSplash || !desktopMeasured || route.pathname !== '/' || !workspace.current?.clientWidth) return;
    let cancelled = false;
    beginVisit.current ??= browserVisit(() => !!workspace.current?.clientWidth && location.pathname === '/');
    void beginVisit.current().then(value => { if (!cancelled) setVisit(value); });
    return () => { cancelled = true; };
  }, [desktopMeasured, route.pathname, showSplash]);

  useLayoutEffect(() => {
    if (!showSplash || !bootDone || !visit) return;
    setIntro(visit.kind === 'first' ? 'chat' : visit.greeting === null ? 'off' : { greeting: visit.greeting });
  }, [bootDone, visit, showSplash]);

  useLayoutEffect(() => {
    if (!showSplash || !desktopMeasured || fieldNotesOpen) return;
    const finish = () => setBootDone(true);
    if (reducedMotion || !bootLayer.current) return finish();
    return startDesktopBoot(bootLayer.current, desktopFolders.length, portfolioApps.length, finish);
  }, [desktopMeasured, fieldNotesOpen, reducedMotion, showSplash]);

  useLayoutEffect(() => {
    const element = workspace.current!;
    const measure = ({ width, height }: WorkArea) => {
      if (!width) setIntro('off');
      setArea((current) => current.width === width && current.height === height ? current : { width, height });
    };
    measure(element.getBoundingClientRect());
    const observer = new ResizeObserver(([entry]) => measure(entry.contentRect));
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
        ...(!fieldNotesOpen && defaultFrame('field-notes')),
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

  const activeWindow = activeWindowId(windows);

  const updateWindow = (id: WindowId, patch: Partial<WindowState>) => {
    setWindows((current) => ({ ...current, [id]: { ...current[id], ...patch } }));
  };

  const dismissMenus = () => {
    setContextMenu(null);
    setWindowMenuOpen(false);
  };

  const endIntro = (restoreFocus = true) => {
    if (restoreFocus) focusAfterUpdate.current = replay.current;
    setIntro('off');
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
    if (selectedProject?.id !== project.id || !windows['project-detail'].open) {
      updateWindow('project-detail', { ...defaultFrame('project-detail'), title: project.name });
    }
    openWindow('project-detail', opener);
  };

  const closeWindow = (id: WindowId) => {
    updateWindow(id, { ...defaultFrame(id), open: false, minimized: false });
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
    if (chatOpen || (event.target as Element).closest('.boot-screen')) {
      event.preventDefault();
      return;
    }
    if ((event.target as HTMLElement).closest('button, a, .mac-window, dialog, .verse-widget')) return;
    event.preventDefault();
    setWindowMenuOpen(false);
    setContextMenu({ x: clamp(event.clientX, 8, window.innerWidth - 230), y: clamp(event.clientY, 38, window.innerHeight - 260) });
  };

  const handleEscape = (event: React.KeyboardEvent) => {
    if (intro !== 'off' || event.key !== 'Escape' || event.defaultPrevented || scriptureAttributionOpen) return;
    if (windowMenuOpen || contextMenu) {
      dismissMenus();
      if (windowMenuOpen) menuTrigger.current?.focus();
    } else if (activeWindow === 'rickroll') closeWindow('rickroll');
  };

  return (
    <main className="desktop" onKeyDown={handleEscape} onContextMenu={handleContextMenu}
      onFocus={dismissOutsideMenus} onPointerDown={dismissOutsideMenus}
      data-touring={touring || undefined}
      onPointerDownCapture={event => {
        if (touring && !(event.target as Element).closest('.pixel-guide')) endIntro(false);
      }}
    >
      {showSplash && !fieldNotesOpen && !reducedMotion && (
        <div ref={bootLayer} className="boot-screen" aria-hidden="true">
          <div className="boot-disc">
            <div className="boot-mark">
              <canvas width={540} height={540} />
            </div>
            <svg viewBox="0 0 200 200" focusable="false">
              <circle cx="100" cy="100" r="97.6" />
              <circle className="boot-arc" cx="100" cy="100" r="97.6" pathLength="100" transform="rotate(-90 100 100)" />
            </svg>
          </div>
        </div>
      )}
      <div className="desktop-surface" inert={chatOpen}>
        <header className="menu-bar">
          <div className="menu-left">
            <button ref={replay} className="menu-name" title="Replay welcome chat" onClick={() => {
              dismissMenus();
              manualReplay.current = true;
              setIntro('chat');
            }}>Penuel</button>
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
          {area.width > 0 && (
            <nav className="desktop-folders" ref={folders} aria-label="Desktop folders">
              {desktopFolders.map(id => {
                const { label, desktop: { windowId } } = portfolioAppById[id];
                return (
                  <button key={id} data-folder={id} type="button" aria-haspopup="dialog"
                    onClick={event => openWindow(windowId, event.currentTarget)}>
                    <img src="/assets/folder.png" width="371" height="304" draggable={false} alt="" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          )}
          {area.width > 0 && now && (
            <Suspense fallback={<div className="verse-widget verse-placeholder" aria-hidden="true" />}>
              <DesktopVerse
                date={now.toISOString().slice(0, 10)}
                triggerRef={scriptureAttributionTriggerRef}
                onAttribution={() => setScriptureAttributionOpen(true)}
              />
            </Suspense>
          )}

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
              <p>Users may not copy or download more than 500 verses of the ESV Bible or more than one half of any book of the ESV Bible.</p>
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
                onResize={(width, height) => updateWindow(id, resizeWindow(fitWindow(windows[id], area), { width, height }, area, id))}
                area={area}
              >
                {id === 'about' && <DesktopAbout onOpen={openWindow} />}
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
                    minimized={chatOpen || activeWindow !== 'rickroll' || backgrounded || !area.width}
                    reducedMotion={reducedMotion}
                    onClose={() => closeWindow('rickroll')}
                  />
                )}
              </MacWindow>
            ))}
          </div>
          <DesktopDock windows={windows} active={activeWindow} onOpen={openWindow}
            contactRef={contact} touring={touring} />

          {contextMenu && (
            <div className="context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={dismissMenus}>
              <button autoFocus onClick={() => openWindow('about')}>About This Portfolio</button>
              <button onClick={() => openWindow('projects')}>Open Projects</button>
              <button onClick={() => openWindow('resume')}>Preview Resume</button>
              <button onClick={() => openWindow('rickroll')}>Open Definitely Important</button>
              <a href={desktopResume} download>Download Resume</a>
              <hr />
              <button onClick={resetDesktop}>Reset Desktop</button>
            </div>
          )}

          <p className="copyright-signature" suppressHydrationWarning>
            © {now?.getFullYear() ?? new Date().getFullYear()} <span>Penuel Stanley-Zebulon</span>
          </p>
        </section>
      </div>
      {chatOpen && !(showSplash && bypass) && <div className="pixel-frost" aria-hidden="true" />}
      {desktopMeasured && intro !== 'off' && (
        <IntroBoundary onError={() => endIntro(false)}>
          <Suspense fallback={showSplash ? null : (
            <button className="pixel-skip" onClick={() => { remember?.('skipped'); endIntro(); }}>Skip intro</button>
          )}>
            <PixelIntro phase={intro} reduced={reducedMotion} folders={folders} contact={contact}
              onChange={setIntro} onExit={endIntro} remember={remember} />
          </Suspense>
        </IntroBoundary>
      )}
    </main>
  );
}

/** @jsxRuntime classic */
import React, { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { greetings, type GreetingId } from '../data/pixelGreetings';
import { create, frame, submit, initialOutcome, type InitialOutcome, type Outcome, type Message } from '../lib/pixelChat';
import { usePixelKeys } from './usePixelKeys';
import { metrics } from '../lib/pixelLayout';
import { PixelGuide } from './PixelGuide';
import { usePixelThread } from './usePixelThread';
// Keep Astro from emitting a stylesheet link on phones and tablets.
import styles from '../styles/pixel-intro.css?inline';

export type IntroPhase = 'boot' | 'chat' | 'off' | { outcome: Outcome } | { greeting: GreetingId };
type Props = {
  phase: IntroPhase;
  remember?: (decision: InitialOutcome | 'skipped') => void;
  reduced: boolean;
  folders: RefObject<HTMLElement | null>;
  contact: RefObject<HTMLButtonElement | null>;
  onChange: (phase: IntroPhase) => void;
  onExit: (restoreFocus?: boolean) => void;
};

export default function PixelIntro({ phase, folders, contact, ...props }: Props) {
  return (
    <>
      <style>{styles}</style>
      {typeof phase === 'object' && 'outcome' in phase && (
        <PixelGuide
          outcome={phase.outcome}
          folders={folders}
          contact={contact}
          reduced={props.reduced}
          onExit={props.onExit}
        />
      )}
      {typeof phase === 'object' && 'greeting' in phase && (
        <Welcome message={greetings[phase.greeting]} reduced={props.reduced} onChange={props.onChange} />
      )}
      {phase === 'chat' && <Conversation {...props} />}
    </>
  );
}

function useConversation(reduced: boolean) {
  const [chat] = useState(() => create(reduced));
  const [view, setView] = useState(() => frame(chat, 0));
  const [stamp] = useState(() => new Date());
  const clock = useRef({ start: performance.now(), pause: null as number | null });
  const elapsed = () => (clock.current.pause ?? performance.now()) - clock.current.start;

  useLayoutEffect(() => {
    chat.reduce = reduced;
    if (reduced) {
      const now = elapsed();
      for (const row of chat.messages) {
        row.at = Math.min(row.at, now);
        row.dots = 0;
      }
      chat.lock = now;
      if (chat.through) chat.reveal = now;
      setView(frame(chat, now));
    }
  }, [chat, reduced]);

  useLayoutEffect(() => {
    const timer = clock.current;
    function visibility() {
      if (document.hidden) {
        timer.pause ??= performance.now();
      } else if (timer.pause !== null) {
        timer.start += performance.now() - timer.pause;
        timer.pause = null;
        setView(frame(chat, elapsed()));
      }
    }
    visibility();
    document.addEventListener('visibilitychange', visibility);
    return () => document.removeEventListener('visibilitychange', visibility);
  }, [chat]);

  useLayoutEffect(() => {
    if (document.hidden || !Number.isFinite(view.awaken)) return;
    const alarm = window.setTimeout(() => {
      if (!document.hidden) setView(frame(chat, elapsed()));
    }, Math.max(6, view.awaken - elapsed() + 2));
    return () => clearTimeout(alarm);
  }, [chat, view]);

  function send(value: string) {
    const now = elapsed();
    if (!submit(chat, value, now)) return false;
    setView(frame(chat, now));
    return true;
  }
  return { view, send, outcome: chat.result, decision: initialOutcome(chat), stamp };
}

function Bubble({ row, active, fill }: { row: Message; active: boolean; fill: (key: string) => void }) {
  const [before, after] = row.key ? row.body.split(row.key) : [row.body];
  return (
    <div className="chip">
      <span className="sr-only">{row.mine ? 'You. ' : 'Pixel Penuel. '}</span>
      <span>
        {before}
        {row.key && (
          <button
            type="button"
            className="key"
            disabled={!active}
            aria-label={'Fill in ' + row.key}
            onClick={() => fill(row.key)}
          >
            {row.key}
          </button>
        )}
        {after}
      </span>
    </div>
  );
}

function Chevron() {
  return (
    <svg width="8" height="14" viewBox="0 0 8 14" fill="none" aria-hidden="true">
      <path
        d="M1.4 1.8 6.55 7 1.4 12.2"
        stroke="currentColor"
        strokeWidth="1.95"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const dimensions = () => metrics(document.documentElement.clientWidth, innerHeight);
type Geometry = ReturnType<typeof dimensions>;

function bubbleStyle(g: Geometry) {
  return {
    fontSize: g.font,
    '--indent': g.inset + 'px',
    '--leading': g.line + 'px',
    '--py': g.pad + 'px',
    '--px': g.px + 'px',
    '--round': g.base / 2 + 'px',
    '--bubble': g.base + 'px'
  };
}

function Identity({ g, stamp }: { g: Geometry; stamp: Date }) {
  const scaled = (n: number) => Math.round(n * g.scale);
  return (
    <header className="hero">
      <div className="headshot" style={{ width: g.face, height: g.face }} />
      <h1
        className="identity"
        style={{
          fontSize: scaled(21),
          lineHeight: g.name + 'px',
          marginTop: g.head - g.face - g.name - g.stamp - (g.mini ? 0 : scaled(4))
        }}
      >
        Pixel Penuel
      </h1>
      <time
        className="stamp"
        dateTime={stamp.toISOString()}
        style={{ fontSize: scaled(14), lineHeight: g.stamp + 'px', marginTop: scaled(4) }}
      >
        Today{'  '}
        {stamp.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
      </time>
    </header>
  );
}

// A short welcome needs the full identity even when the long thread would collapse it.
const welcomeSize = () => metrics(document.documentElement.clientWidth, Math.max(535, innerHeight));

function Welcome({ message, reduced, onChange }: Pick<Props, 'reduced' | 'onChange'> & { message: string }) {
  const [stamp] = useState(() => new Date());
  const [g, setGeometry] = useState(welcomeSize);
  const [stage, setStage] = useState<'typing' | 'reading' | 'leaving'>('typing');
  const root = useRef<HTMLElement>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const leaving = stage === 'leaving';
  const skip = () => setStage('leaving');

  usePixelKeys(root, (event, panel) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      skip();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      panel.querySelector('button')?.focus({ preventScroll: true });
    }
  });

  useLayoutEffect(() => {
    const resize = () => setGeometry(welcomeSize());
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);

  useLayoutEffect(() => {
    if (stage === 'leaving') {
      if (reduced) return onChange('off');
      const fade = window.setTimeout(() => onChange('off'), 590);
      return () => clearTimeout(fade);
    }
    const chip = bubble.current!;
    const typing = stage === 'typing';
    // Include the typing and frost transitions in the 3–5 second budget.
    const reading = Math.min(3980, 1940 + message.length * 23);
    let remaining = typing ? (reduced ? 0 : 430) : reduced ? Math.max(3000, reading) : reading;
    let started = 0;
    let timer: number | undefined;
    let hovering = false;
    function update() {
      const selection = document.getSelection();
      const selected = selection && !selection.isCollapsed && selection.containsNode(chip, true);
      if (document.hidden || hovering || selected) {
        if (timer === undefined) return;
        clearTimeout(timer);
        timer = undefined;
        remaining -= performance.now() - started;
      } else if (timer === undefined) {
        started = performance.now();
        timer = window.setTimeout(() => setStage(typing ? 'reading' : 'leaving'), remaining);
      }
    }
    // A pointer parked in the middle before the welcome appeared isn't intent.
    function move() { hovering = true; update(); }
    function leave() { hovering = false; update(); }
    update();
    chip.addEventListener('pointermove', move);
    chip.addEventListener('pointerleave', leave);
    document.addEventListener('selectionchange', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      chip.removeEventListener('pointermove', move);
      chip.removeEventListener('pointerleave', leave);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, [stage, reduced, message, onChange]);

  const typing = stage === 'typing';
  return (
    <section ref={root} className={'pixel-chat returning' + (leaving ? ' leaving' : '')}
      inert={leaving} aria-label="Welcome from Pixel Penuel">
      <button className="pixel-skip" type="button" onClick={skip}>
        Skip intro <Chevron />
      </button>
      <div className="conversation" style={{ ...bubbleStyle(g), width: g.W, gap: g.spacing }}>
        <Identity g={g} stamp={stamp} />
        <div className="row tail" role="status" aria-live="polite" aria-atomic="true">
          {typing && !reduced && <div className="typing" aria-hidden="true"><i /><i /><i /></div>}
          <div ref={bubble} aria-hidden={typing} className={typing ? 'chip pending' : 'chip arrive'}>
            {message}
          </div>
        </div>
      </div>
    </section>
  );
}

type ChatProps = Pick<Props, 'reduced' | 'onChange' | 'onExit' | 'remember'>;
function Conversation({ reduced, onChange, onExit, remember }: ChatProps) {
  function skip() {
    remember?.('skipped');
    onExit();
  }
  const { view, send, outcome, decision, stamp } = useConversation(reduced);
  const [g, setGeometry] = useState(dimensions);
  const [draft, setDraft] = useState('');
  const [leaving, setLeaving] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const latest = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const composing = useRef(false);
  const scroll = usePixelThread(lane, latest, view.messages, view.typing, reduced);
  const restore = useRef<(() => void) | null>(null);
  const focusContinue = useRef(false);
  const clue = view.key && view.messages.findLast((m) => m.key);
  const scaled = (n: number) => Math.round(n * g.scale);
  const size = scaled(35);
  const style = {
    width: g.W,
    height: g.total,
    left: g.left,
    top: g.y,
    ...bubbleStyle(g),
    '--same': g.same + 'px',
    '--other': g.other + 'px',
    '--edge': Math.round((g.inputH - size) / 2) + 'px',
    '--lead': scaled(20) + 'px'
  } as CSSProperties;

  useLayoutEffect(() => {
    function resize() {
      restore.current ??= scroll.current?.beforeResize() ?? null;
      setGeometry(dimensions());
    }
    window.addEventListener('resize', resize);
    if (!document.hidden && dialog.current?.clientWidth) {
      (matchMedia('(pointer:fine)').matches ? input.current : dialog.current)?.focus({ preventScroll: true });
    }
    return () => window.removeEventListener('resize', resize);
  }, [scroll]);

  useLayoutEffect(() => {
    restore.current?.();
    restore.current = null;
  }, [g]);

  useLayoutEffect(() => {
    if (view.showGo && focusContinue.current && !document.hidden && dialog.current?.clientWidth) {
      // A focus handoff can inherit :focus-visible from the text field. Only
      // a new Tab navigation should underline Continue, even after a clue Tab.
      dialog.current.classList.remove('keys');
      next.current?.focus({ preventScroll: true });
    }
  }, [view.showGo]);

  useLayoutEffect(() => {
    if (!leaving) return;
    if (reduced) return onChange({ outcome });
    const timer = window.setTimeout(() => onChange({ outcome }), 590);
    return () => clearTimeout(timer);
  }, [leaving, reduced, outcome, onChange]);

  function fill(value: string) {
    setDraft(value);
    input.current?.focus({ preventScroll: true });
  }

  function respond() {
    if (composing.current || !send(draft)) return;
    setDraft('');
    focusContinue.current = true;
    input.current?.focus({ preventScroll: true });
  }

  usePixelKeys(dialog, (e, root) => {
    if (composing.current) return;
    if (e.target === document.body || e.target === root) {
      if (e.key === 'Enter') {
        e.preventDefault();
        (next.current ?? input.current)?.focus({ preventScroll: true });
        return;
      }
      if (e.key.length === 1 && e.key.trim() && !view.through && draft.length < 24) {
        e.preventDefault();
        fill(draft + e.key);
        return;
      }
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      skip();
    }
    if (e.key === 'Enter' && (e.repeat || e.target === input.current)) {
      e.preventDefault();
      // WebKit can end composition just before the confirming Enter.
      if (!e.repeat && Reflect.get(e, 'keyCode') !== 229) respond();
    }
    if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault();
      scroll.current?.page(e.key === 'PageUp' ? -1 : 1);
    }
    if (e.target === lane.current && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      scroll.current?.goTo(e.key === 'Home' ? 0 : Infinity);
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      focusContinue.current = false;
      root.classList.add('keys');
      const controls = [
        ...root.querySelectorAll<HTMLElement>('button:enabled:not([hidden]), input, [tabindex="0"]')
      ];
      const index = controls.indexOf(document.activeElement as HTMLElement);
      const start = index < 0 && e.shiftKey ? 0 : index;
      const target = controls[(start + (e.shiftKey ? -1 : 1) + controls.length) % controls.length];
      target?.focus({ preventScroll: true });
      if (target?.classList.contains('key')) target.scrollIntoView({ block: 'nearest' });
    }
  });

  return (
    <section
      className={'pixel-chat' + (leaving ? ' leaving' : '')}
      ref={dialog}
      tabIndex={-1}
      inert={leaving}
      role="dialog"
      aria-modal="true"
      aria-label="Chat with Pixel Penuel, head of security"
      aria-describedby="pixel-hint"
      onPointerDown={(e) => {
        e.currentTarget.classList.remove('keys');
        focusContinue.current = false;
      }}
    >
      <button className="pixel-skip" type="button" onClick={skip}>
        Skip intro <Chevron />
      </button>
      <div className="conversation" style={style}>
        <Identity g={g} stamp={stamp} />
        <div className="lane" style={{ top: g.head + g.spacing, height: g.body }}>
          <div
            ref={lane}
            className="thread"
            id="pixel-thread"
            role="region"
            tabIndex={-1}
            aria-label="Conversation history. Scroll or press Page Up and Page Down."
          >
            <div
              className="announcements"
              role="log"
              aria-label="Conversation"
              aria-live="polite"
              aria-relevant="additions"
            >
              {view.messages.map((row, i) => {
                const different = i > 0 && row.mine !== view.messages[i - 1].mine;
                const tail = row.mine !== view.messages[i + 1]?.mine;
                return (
                  <div
                    key={i}
                    className={
                      'row' + (row.mine ? ' mine' : '') + (different ? ' is-other' : '') + (tail ? ' tail' : '')
                    }
                  >
                    <Bubble row={row} active={row === clue} fill={fill} />
                  </div>
                );
              })}
              {view.typing && (
                <div key="typing" className={'row' + (view.messages.at(-1)?.mine ? ' is-other' : '')} aria-hidden="true">
                  <div className="typing">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              )}
            </div>
          </div>
          <button
            hidden
            ref={latest}
            className="latest"
            type="button"
            aria-label="Jump to latest message"
            aria-controls="pixel-thread"
            onClick={() => {
              scroll.current?.bottom();
              (next.current ?? input.current)?.focus({ preventScroll: true });
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 20 20"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10 3v13m-5.7-5.4L10 16.3l5.7-5.7" />
            </svg>
          </button>
        </div>
        <div className="sr-only" id="pixel-hint">
          This playful introduction runs locally. Use the word Pixel Penuel gives you. Never type a real password.
          Press Escape to skip.
        </div>
        <div className="footer" style={{ height: g.inputH }}>
          {view.showGo ? (
            <button className="continue" ref={next} type="button" onClick={() => {
              remember?.(decision);
              setLeaving(true);
            }}>
              Continue <Chevron />
            </button>
          ) : (
            <form
              className="compose"
              autoComplete="off"
              aria-label="Local chat"
              onSubmit={(e) => {
                e.preventDefault();
                respond();
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget) input.current?.focus();
              }}
            >
              <input
                ref={input}
                className="reply"
                type="text"
                value={draft}
                readOnly={view.through}
                onChange={(e) => setDraft(e.currentTarget.value)}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                aria-label={view.key ? 'Reply with ' + view.key : 'Your reply to Pixel Penuel'}
                aria-describedby="pixel-hint"
                placeholder={view.through ? 'Pixel Penuel is typing…' : view.key ? 'Type ' + view.key : 'Message'}
                maxLength={24}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                data-1p-ignore=""
                data-lpignore="true"
              />
              <button
                className="send"
                style={{ width: size, height: size }}
                type="submit"
                disabled={view.through || !draft.trim()}
                aria-label="Send reply"
              >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.55"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 20V4.1M5.15 11 12 4.1 18.85 11" />
                </svg>
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}

/** @jsxRuntime classic */
import React, { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { usePixelKeys } from './usePixelKeys';
import { closingTip, type Outcome } from '../lib/pixelChat';
import { liftFor, pointTo, silhouette } from '../lib/pixelLayout';

const tour = [
  ['About Me', 'Meet Penuel and flip through a few of his Polaroids.', 'about-me'],
  ['Projects', 'Explore his work, from MRI models to tools that help patients.', 'projects'],
  ['Experience', 'See his roles, leadership, awards and certifications.', 'experience'],
  ['Resume', 'Preview his résumé or save a copy for later.', 'resume'],
  ['Messages', '', 'contact']
] as const;

type Props = {
  outcome: Outcome;
  reduced: boolean;
  folders: RefObject<HTMLElement | null>;
  contact: RefObject<HTMLButtonElement | null>;
  onExit: (restoreFocus?: boolean) => void;
};

export function PixelGuide({ outcome, reduced, folders, contact, onExit }: Props) {
  const [step, setStep] = useState(0);
  const [title, description, id] = tour[step];
  const guide = useRef<HTMLElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const edge = useRef<SVGPathElement>(null);
  const note = useRef<HTMLDivElement>(null);
  const prior = useRef<ReturnType<typeof pointTo> | null>(null);
  const departure = useRef<Animation | null>(null);
  const dock = id === 'contact';

  function move(to: number) {
    const panel = guide.current;
    if (!panel || departure.current) return;
    const done = to >= tour.length;
    const finish = () => {
      if (done) onExit();
      else setStep(to);
    };
    // Fade the current tip for the jump to/from the Dock. Adjacent folder
    // tips travel directly, and Escape and outside clicks always exit at once.
    if (reduced || !panel.animate || (!dock && to < tour.length - 1)) return finish();
    const animation = panel.animate(
      [{ opacity: 1, transform: 'scale(1)' }, { opacity: 0, transform: 'scale(.98)' }],
      { duration: 128, easing: 'ease-out', fill: 'forwards' }
    );
    departure.current = animation;
    animation.onfinish = finish;
  }

  useLayoutEffect(() => {
    const panel = guide.current!,
      rail = folders.current!,
      button = contact.current!;
    const target = dock ? button : rail.querySelector<HTMLElement>(`[data-folder="${id}"] img`)!;
    const last = prior.current;
    if (!dock)
      target.closest('button')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const animations: Animation[] = [];
    const stop = () => {
      for (const animation of animations) animation.cancel();
    };
    function position() {
      const a = target.getBoundingClientRect();
      const w = panel.offsetWidth,
        h = panel.offsetHeight;
      const point = pointTo(a, w, h, innerWidth, innerHeight, dock ? 'dock' : 'folder', reduced);
      const { x, y, side, anchor } = point;
      if (dock) button.style.setProperty('--rise', -liftFor(a.width) + 'px');
      const path = silhouette(w, h, side, anchor);
      panel.style.setProperty('--shape', 'path("' + path + '")');
      edge.current!.setAttribute('d', path);
      panel.style.left = x + 'px';
      panel.style.top = y + 'px';
      panel.style.transformOrigin =
        side === 'left' ? '-11px ' + anchor + 'px' : anchor + 'px ' + (side === 'bottom' ? h + 11 : -11) + 'px';
      prior.current = point;
      return point;
    }
    const { x, y, side } = position();
    if (dock) button.classList.add('pixel-lift');
    if (!reduced && panel.animate) {
      if (!dock && last?.side === side && Math.abs(last.y - y) < 170) {
        animations.push(
          panel.animate([{ transform: `translate(${last.x - x}px,${last.y - y}px)` }, { transform: 'none' }], {
            duration: 310,
            easing: 'cubic-bezier(.25,.8,.24,1)'
          })
        );
        animations.push(
          note.current!.animate([{ opacity: 0.1 }, { opacity: 1 }], {
            duration: 223,
            delay: 36,
            fill: 'backwards',
            easing: 'ease-out'
          })
        );
      } else {
        const origin =
          side === 'left' ? 'translateX(-5px)' : side === 'bottom' ? 'translateY(5px)' : 'translateY(-5px)';
        animations.push(
          panel.animate(
            [
              { opacity: 0, transform: origin + ' scale(.973)' },
              { opacity: 1, transform: 'none' }
            ],
            {
              duration: 266,
              delay: dock ? 148 : last ? 82 : 45,
              fill: 'backwards',
              easing: 'cubic-bezier(.2,.82,.2,1)'
            }
          )
        );
      }
    }
    panel.classList.remove('keys');
    if (panel.clientWidth) next.current?.focus({ preventScroll: true });
    const resize = () => {
      if (!panel.clientWidth) return;
      stop();
      if (!dock)
        target.closest('button')?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
      position();
    };
    const observer = new ResizeObserver(() => position());
    for (const el of [panel, target, rail, button.parentElement!]) observer.observe(el);
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    rail.addEventListener('scroll', position);
    return () => {
      if (departure.current) {
        departure.current.onfinish = null;
        departure.current.cancel();
        departure.current = null;
      }
      observer.disconnect();
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      rail.removeEventListener('scroll', position);
      stop();
      button.classList.remove('pixel-lift');
      button.style.removeProperty('--rise');
    };
  }, [id, dock, reduced, folders, contact]);

  usePixelKeys(guide, (e, root) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      root.classList.add('keys');
      const buttons = [...root.querySelectorAll('button')];
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
      buttons[(i + buttons.length + (e.shiftKey ? -1 : 1)) % buttons.length].focus({ preventScroll: true });
    }
    if (e.repeat) {
      if (e.key === 'Enter') e.preventDefault();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      onExit();
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      move(step + 1);
    }
    if (e.key === 'ArrowLeft' && step > 0) {
      e.preventDefault();
      move(step - 1);
    }
  });
  return (
    <aside
      ref={guide}
      onPointerDown={() => guide.current?.classList.remove('keys')}
      className="pixel-guide"
      role="dialog"
      aria-labelledby="pixel-title"
      aria-describedby="pixel-note"
    >
      <span className="paper" aria-hidden="true" />
      <svg className="edge" aria-hidden="true">
        <path ref={edge} />
      </svg>
      <button className="stop" aria-label="Dismiss guide" onClick={() => move(tour.length)}>
        <svg
          width="21"
          height="21"
          viewBox="0 0 12 12"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="m2 2 8 8M10 2 2 10" />
        </svg>
      </button>
      <div ref={note} aria-live="polite" aria-atomic="true">
        <h2 id="pixel-title">{title}</h2>
        <p id="pixel-note">{dock ? closingTip(outcome) : description}</p>
      </div>
      <div className="foot">
        <span className="pages" role="img" aria-label={`Tip ${step + 1} of ${tour.length}`}>
          {tour.map(([label], i) => (
            <i key={label} className={i === step ? 'lit' : ''} />
          ))}
        </span>
        {step > 0 && (
          <button className="nav" onClick={() => move(step - 1)}>
            Back
          </button>
        )}
        <button className="nav next" ref={next} onClick={() => move(step + 1)}>
          {dock ? 'Done' : 'Next'}
        </button>
      </div>
    </aside>
  );
}

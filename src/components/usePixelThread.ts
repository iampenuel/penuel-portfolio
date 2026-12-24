import { useLayoutEffect, useRef, type RefObject } from 'react';
import type { Message } from '../lib/pixelChat';

// The browser owns wheel/touch momentum. Only animate our own writes, and
// yield immediately if the reader moves the scrollbar or touches the lane.
export function observeThread(lane: HTMLDivElement, latest: HTMLButtonElement) {
  let following = true;
  let raf = 0,
    fade = 0,
    lastWritten = 0;
  const limit = () => Math.max(0, lane.scrollHeight - lane.clientHeight);
  const atBottom = () => limit() - lane.scrollTop <= 3;

  function indicate() {
    const more = !atBottom();
    lane.classList.toggle('above', lane.scrollTop > 3);
    lane.classList.toggle('below', more);
    lane.tabIndex = limit() > 2 ? 0 : -1;
    if (!more) latest.classList.remove('new');
    latest.hidden = following || !more;
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function interrupt() {
    stop();
    following = atBottom();
    indicate();
  }

  function goTo(y: number, instant = false) {
    stop();
    const from = lane.scrollTop,
      to = Math.min(limit(), Math.max(0, y));
    following = limit() - to <= 3;
    const write = (value: number) => {
      lane.scrollTop = value;
      lastWritten = lane.scrollTop;
    };
    if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches || Math.abs(to - from) < 2) {
      write(to);
      indicate();
      return;
    }
    const length = Math.min(295, 170 + Math.abs(to - from) * 0.35),
      start = performance.now();
    lastWritten = from;
    function tick(t: number) {
      if (Math.abs(lane.scrollTop - lastWritten) > 1.5) return interrupt();
      const u = Math.min(1, Math.max(0, (t - start) / length));
      write(from + (to - from) * (1 - (1 - u) ** 3));
      raf = u < 1 ? requestAnimationFrame(tick) : 0;
      if (!raf) following = atBottom();
      indicate();
    }
    raf = requestAnimationFrame(tick);
    indicate();
  }

  const controller = new AbortController();
  const options = { passive: true, signal: controller.signal };
  lane.addEventListener(
    'scroll',
    () => {
      if (!raf || Math.abs(lane.scrollTop - lastWritten) > 1.5) interrupt();
      else indicate();
      lane.classList.add('moving');
      clearTimeout(fade);
      fade = window.setTimeout(() => lane.classList.remove('moving'), 650);
    },
    options
  );
  for (const event of ['pointerdown', 'touchstart', 'wheel']) {
    lane.addEventListener(
      event,
      () => {
        if (raf) interrupt();
      },
      options
    );
  }
  return {
    goTo,
    bottom: () => goTo(limit()),
    page: (direction: number) => goTo(lane.scrollTop + direction * lane.clientHeight * 0.85),
    beforeResize() {
      stop();
      const first =
        !following &&
        Array.from(lane.querySelectorAll<HTMLElement>('.row')).find(
          (el) => el.offsetTop + el.offsetHeight > lane.scrollTop
        );
      const offset = first ? first.offsetTop - lane.scrollTop : 0;
      return () => goTo(first ? first.offsetTop - offset : limit(), true);
    },
    sync(added: Message[], instant: boolean) {
      if (added.some((m) => m.mine)) following = true;
      if (following) {
        if (!instant) {
          if (added.length) {
            const rows = lane.querySelectorAll('.chip');
            for (let i = rows.length - added.length; i < rows.length; i++) rows[i].classList.add('arrive');
          }
          lane.querySelector('.typing')?.classList.add('arrive');
        }
        goTo(limit(), instant);
      } else {
        if (added.length) latest.classList.add('new');
        if (atBottom()) following = true;
        indicate();
      }
    },
    dispose() {
      controller.abort();
      stop();
      clearTimeout(fade);
    }
  };
}

export function usePixelThread(
  lane: RefObject<HTMLDivElement | null>,
  latest: RefObject<HTMLButtonElement | null>,
  messages: Message[],
  typing: boolean,
  reduced: boolean
) {
  const thread = useRef<ReturnType<typeof observeThread> | null>(null);
  const count = useRef(0);
  useLayoutEffect(() => {
    const scroll = observeThread(lane.current!, latest.current!);
    thread.current = scroll;
    return () => {
      scroll.dispose();
      thread.current = null;
    };
  }, []);
  useLayoutEffect(() => {
    thread.current?.sync(messages.slice(count.current), reduced || document.hidden);
    count.current = messages.length;
  }, [messages, typing, reduced]);
  return thread;
}

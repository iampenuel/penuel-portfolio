import { useEffectEvent, useLayoutEffect, type RefObject } from 'react';

// Safari may leave focus on the body after a click. Listen only for the
// visible intro, and never intercept keys intended for another surface.
export function usePixelKeys(ref: RefObject<HTMLElement | null>, handle: (event: KeyboardEvent, root: HTMLElement) => void) {
  const onKey = useEffectEvent(handle);
  useLayoutEffect(() => {
    function keydown(event: KeyboardEvent) {
      const root = ref.current;
      if (!root?.clientWidth || root.inert || document.hidden || event.defaultPrevented) return;
      if (event.target !== document.body && !root.contains(event.target as Node)) return;
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
      onKey(event, root);
    }
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [ref]);
}

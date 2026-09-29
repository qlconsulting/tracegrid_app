import { useEffect, useRef } from 'react';
import animations from './animations.json';

// The archive's animations stay within this dashboard, including mounted dialogs.
export function useDashboardAnimations() {
  const ref = useRef(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const applied = new WeakMap();
    const running = new Set();
    const apply = () => {
      for (const { selector, frames, duration, iterations } of animations) {
        for (const node of root.querySelectorAll(selector)) {
          const previous = applied.get(node) || new Set();
          if (previous.has(selector)) continue;
          previous.add(selector);
          applied.set(node, previous);
          running.add(node.animate(frames, {
            duration,
            iterations: iterations === 'infinite' ? Infinity : iterations,
            easing: 'ease-in-out',
          }));
        }
      }
    };
    apply();
    const observer = new MutationObserver(apply);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    return () => {
      observer.disconnect();
      for (const animation of running) animation.cancel();
    };
  }, []);
  return ref;
}

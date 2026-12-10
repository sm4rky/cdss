import { useCallback, useLayoutEffect, useRef } from 'react';
import type { ComponentPropsWithRef } from 'react';
import { createTabEdge, stepTabEdge, targetTabEdges } from '@/lib/tab-pill-spring';

type Props = ComponentPropsWithRef<'span'> & {
  position: number;
  size: number;
  vertical: boolean;
};

// Base UI measures the selected tab; only this decorative underline is animated.
export function TabLineIndicator({ position, size, vertical, ref, ...props }: Props) {
  const element = useRef<HTMLSpanElement>(null);
  const motion = useRef({ start: createTabEdge(0), end: createTabEdge(0), ready: false, vertical });
  const setRef = useCallback((node: HTMLSpanElement | null) => {
    element.current = node;
    if (typeof ref === 'function') return ref(node);
    if (ref) ref.current = node;
  }, [ref]);

  useLayoutEffect(() => {
    const el = element.current;
    if (!el || size <= 0) return;
    const state = motion.current;
    const { start, end } = state;
    targetTabEdges(start, end, position, size);
    if (!state.ready || state.vertical !== vertical) {
      start.x = start.target; end.x = end.target;
      start.velocity = end.velocity = 0;
      state.ready = true; state.vertical = vertical;
    }
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let last = performance.now();
    function render(now: number) {
      const dt = Math.min((now - last) / 1000, 1 / 30) / 4;
      last = now;
      if (media.matches) {
        start.x = start.target; end.x = end.target;
        start.velocity = end.velocity = 0;
      } else {
        for (let i = 0; i < 4; i++) { stepTabEdge(start, dt); stepTabEdge(end, dt); }
      }
      const length = Math.max(0, end.x - start.x);
      el!.style.transform = vertical ? `translateY(${start.x}px)` : `translateX(${start.x}px)`;
      el!.style.width = vertical ? '2px' : `${length}px`;
      el!.style.height = vertical ? `${length}px` : '2px';
      const moving = [start, end].some((edge) => Math.abs(edge.x - edge.target) > 0.01 || Math.abs(edge.velocity) > 0.01);
      if (moving) frame = requestAnimationFrame(render);
      else {
        // Finish exactly at the measured edges, without a fractional-pixel drift.
        start.x = start.target; end.x = end.target;
        el!.style.transform = vertical ? `translateY(${position}px)` : `translateX(${position}px)`;
        el!.style.width = vertical ? '2px' : `${size}px`;
        el!.style.height = vertical ? `${size}px` : '2px';
        frame = 0;
      }
    }
    function reduceChanged() {
      cancelAnimationFrame(frame);
      last = performance.now();
      render(last);
    }
    media.addEventListener('change', reduceChanged);
    render(last);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener('change', reduceChanged);
    };
  }, [position, size, vertical]);

  return <span {...props} ref={setRef} />;
}

import { useCallback, useLayoutEffect, useRef } from 'react';
import type { ComponentPropsWithRef } from 'react';

type Props = ComponentPropsWithRef<'span'> & { checked: boolean };
const spring = (x: number, k: number, c: number) => ({ x, t: x, v: 0, k, c });
const clamp = (x: number) => Math.max(0, Math.min(1, x));
function step(s: ReturnType<typeof spring>, dt: number) {
  s.v += (-s.k * (s.x - s.t) - s.c * s.v) * dt;
  s.x += s.v * dt;
}

// DesignBookmark toggle-switch/switch.js: position 320/18, stretch 300/20,
// stretch velocity 60. Base UI remains responsible for the actual checked state.
export function SpringSwitchThumb({ checked, ref, ...props }: Props) {
  const thumb = useRef<HTMLSpanElement>(null);
  const motion = useRef({ position: spring(0, 320, 18), stretch: spring(0, 300, 20), ready: false, checked });
  const setRef = useCallback((node: HTMLSpanElement | null) => {
    thumb.current = node;
    if (typeof ref === 'function') return ref(node);
    if (ref) ref.current = node;
  }, [ref]);

  useLayoutEffect(() => {
    const knob = thumb.current!;
    const track = knob.parentElement!;
    const state = motion.current;
    const { position, stretch } = state;
    position.t = Number(checked);
    if (!state.ready) {
      position.x = position.t;
      state.ready = true;
    } else if (state.checked !== checked) {
      stretch.v = 60;
    }
    state.checked = checked;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let last = performance.now();
    let frame = 0;
    function render(now: number) {
      const dt = Math.max(0, Math.min((now - last) / 1000, 1 / 30)) / 4;
      last = now;
      if (media.matches) {
        position.x = position.t; position.v = 0;
        stretch.x = stretch.v = 0;
      } else {
        for (let i = 0; i < 4; i++) { step(position, dt); step(stretch, dt); }
      }
      const moving = [position, stretch].some((s) => Math.abs(s.x - s.t) > 0.001 || Math.abs(s.v) > 0.001);
      if (!moving) {
        position.x = position.t; position.v = 0;
        stretch.x = stretch.v = 0;
      }
      // Default geometry is the original 52x32, with a 26px knob and 20px travel.
      // Derive the geometry so custom sizes and responsive changes stay aligned.
      const height = track.clientHeight || 32;
      const width = track.clientWidth || 52;
      const diameter = Math.max(1, height - 6);
      const grow = clamp(stretch.x) * 10 * diameter / 26;
      const x = position.x * Math.max(0, width - height);
      const logicalX = checked ? x - grow * clamp(position.x) : x;
      const rtl = getComputedStyle(track).direction === 'rtl';
      const offset = rtl ? width - height - logicalX - grow : logicalX;
      knob.style.width = `${diameter + grow}px`;
      knob.style.height = `${diameter}px`;
      knob.style.transform = `translateX(${offset}px)`;
      track.style.background = `color-mix(in srgb, var(--primary) ${clamp(position.x) * 100}%, var(--input))`;
      frame = moving ? requestAnimationFrame(render) : 0;
    }
    function refresh() {
      cancelAnimationFrame(frame);
      last = performance.now();
      render(last);
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refresh);
    observer?.observe(track);
    media.addEventListener('change', refresh);
    window.addEventListener('resize', refresh);
    render(last);
    return () => {
      cancelAnimationFrame(frame); observer?.disconnect();
      media.removeEventListener('change', refresh);
      window.removeEventListener('resize', refresh);
    };
  }, [checked]);

  return <span {...props} ref={setRef} />;
}

import { useLayoutEffect, useRef } from 'react';

const spring = (x: number, t: number, k: number, c: number) => ({ x, t, k, c, v: 0 });
const clamp = (n: number) => Math.max(0, Math.min(1, n));

// DesignBookmark side.js values; use its four simulation substeps per frame.
export function useSidebarMotion(open: boolean, pathname: string, isMobile: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || isMobile) return;
    const root = panel.parentElement!;
    const gap = root.querySelector<HTMLElement>('[data-slot="sidebar-gap"]')!;
    const arrow = panel.querySelector<SVGElement>('[data-collapse-arrow]')!;
    const brand = panel.querySelector<HTMLElement>('[data-sidebar-brand]')!;
    const highlight = panel.querySelector<HTMLElement>('[data-sidebar-highlight]')!;
    const active = panel.querySelector<HTMLElement>('[aria-current="page"]');
    const initial = !panel.dataset.motionReady;
    const w = spring(parseFloat(panel.style.width) || (open ? 256 : 64), open ? 256 : 64, 260, 24);
    const r = spring(Number(arrow.dataset.rotation ?? (open ? 0 : 1)), open ? 0 : 1, 300, 22);
    const y = spring(initial ? active?.parentElement?.offsetTop ?? 0 : Number(highlight.dataset.y ?? 0), active?.parentElement?.offsetTop ?? 0, 380, 28);
    const labels = Array.from(panel.querySelectorAll<HTMLElement>('[data-sidebar-label]')).map((el, i) => ({
      el, delay: initial || !open ? 0 : 0.06 + i * 0.04,
      s: spring(initial ? Number(open) : Number(el.style.opacity || 0), Number(open), 300, 26),
    }));
    panel.dataset.motionReady = 'true';
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let last = performance.now();
    let elapsed = 0;
    let frame = 0;
    function render(now: number) {
      const dt = Math.min((now - last) / 1000, 1 / 30);
      last = now;
      elapsed += dt;
      y.t = active?.parentElement?.offsetTop ?? 0;
      const springs = [w, r, y, ...labels.filter((l) => elapsed >= l.delay || media.matches).map((l) => l.s)];
      springs.forEach((s) => {
        if (media.matches) { s.x = s.t; s.v = 0; return; }
        for (let i = 0; i < 4; i++) {
          s.v += (-s.k * (s.x - s.t) - s.c * s.v) * dt / 4;
          s.x += s.v * dt / 4;
        }
      });
      panel!.style.width = gap.style.width = `${w.x}px`;
      arrow.style.transform = `rotate(${r.x * 180}deg)`;
      arrow.dataset.rotation = String(r.x);
      brand.style.opacity = String(clamp(1 - r.x * 2));
      labels.forEach(({ el, s }) => {
        const opacity = clamp(s.x);
        el.style.opacity = String(opacity);
        el.style.transform = `translateX(${(1 - opacity) * -10}px)`;
      });
      highlight.style.transform = `translateY(${y.x}px)`;
      highlight.style.opacity = active ? '1' : '0';
      highlight.dataset.y = String(y.x);
      const moving = [w, r, y, ...labels.map((l) => l.s)]
        .some((s) => Math.abs(s.x - s.t) > 0.01 || Math.abs(s.v) > 0.01);
      frame = moving ? requestAnimationFrame(render) : 0;
    }
    function refresh() {
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(render); }
    }
    media.addEventListener('change', refresh);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refresh);
    if (active) observer?.observe(active);
    render(last);
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      media.removeEventListener('change', refresh);
    };
  }, [open, pathname, isMobile]);
  return ref;
}

import { useLayoutEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  clinicianNavigation,
  isNavigationItemActive,
} from '@/config/navigation';
import { cn } from '@/lib/utils';

// DesignBookmark Bottom bar: retain its component-specific springs and integrator.
const spring = (x: number, k: number, c: number) => ({ x, t: x, v: 0, k, c });
type Spring = ReturnType<typeof spring>;
function step(s: Spring, dt: number) {
  s.v += (-s.k * (s.x - s.t) - s.c * s.v) * dt;
  s.x += s.v * dt;
}
const clamp = (n: number) => Math.max(0, Math.min(1, n));

export function MobileBottomNavigation() {
  const { pathname } = useLocation();
  const barRef = useRef<HTMLDivElement>(null);
  const activeIndex = clinicianNavigation.findIndex((item) =>
    isNavigationItemActive(item, pathname),
  );

  useLayoutEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const highlight = bar.querySelector<HTMLElement>('[data-highlight]')!;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const tabs = Array.from(bar.querySelectorAll<HTMLAnchorElement>('a')).map((el, i) => {
      const label = el.querySelector<HTMLElement>('[data-label]')!;
      const text = label.firstElementChild as HTMLElement;
      const width = spring(parseFloat(label.style.width) || 0, 300, 26);
      width.t = i === activeIndex ? text.getBoundingClientRect().width + 8 : 0;
      const pop = spring(1, 520, 14);
      if (i === activeIndex) { pop.x = 0.72; pop.v = 6; }
      return { el, label, text, width, pop, icon: el.querySelector('svg')! };
    });
    const x = spring(parseFloat(highlight.dataset.x ?? '0'), 340, 28);
    const width = spring(parseFloat(highlight.style.width) || 0, 340, 28);
    let frame = 0;
    let last = performance.now();
    let disposed = false;

    function render(now: number) {
      if (!bar || disposed) return;
      const dt = Math.min((now - last) / 1000, 1 / 30) / 4;
      last = now;
      for (let sub = 0; sub < 4; sub++) {
        tabs.forEach((tab) => {
          if (media.matches) {
            tab.width.x = tab.width.t; tab.width.v = 0;
            tab.pop.x = 1; tab.pop.v = 0;
          } else { step(tab.width, dt); step(tab.pop, dt); }
          const w = Math.max(0, tab.width.x);
          const full = tab.text.getBoundingClientRect().width + 8;
          tab.label.style.width = `${w}px`;
          tab.label.style.paddingLeft = `${clamp(w / full) * 8}px`;
          tab.label.style.opacity = String(clamp(w / full * 1.4 - 0.4));
          tab.icon.style.transform = `scale(${tab.pop.x})`;
        });
        const active = tabs[activeIndex];
        x.t = active?.el.offsetLeft ?? 0;
        width.t = active?.el.offsetWidth ?? 0;
        if (media.matches || !highlight.dataset.x) {
          x.x = x.t; x.v = 0; width.x = width.t; width.v = 0;
        } else { step(x, dt); step(width, dt); }
        highlight.dataset.x = String(x.x);
      }
      highlight.style.transform = `translateX(${x.x}px)`;
      highlight.style.width = `${Math.max(0, width.x)}px`;
      const moving = [x, width, ...tabs.flatMap((t) => [t.width, t.pop])]
        .some((s) => Math.abs(s.x - s.t) > 0.01 || Math.abs(s.v) > 0.01);
      frame = moving ? requestAnimationFrame(render) : 0;
    }
    function refresh() {
      tabs.forEach((tab, i) => {
        tab.width.t = i === activeIndex ? tab.text.getBoundingClientRect().width + 8 : 0;
      });
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(render); }
    }
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(refresh);
    tabs.forEach((tab) => observer?.observe(tab.text));
    observer?.observe(bar);
    media.addEventListener('change', refresh);
    void document.fonts?.ready.then(() => { if (!disposed) refresh(); });
    render(last);
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      media.removeEventListener('change', refresh);
    };
  }, [activeIndex]);

  return (
    <nav
      aria-label="Mobile navigation"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] md:hidden"
    >
      <div ref={barRef} className="pointer-events-auto relative flex w-full items-center gap-1 rounded-2xl border bg-background p-2 shadow-lg">
        <span data-highlight aria-hidden="true" className="pointer-events-none absolute top-2 left-0 h-11 rounded-lg bg-primary" />
      {clinicianNavigation.map((item) => {
        const active = isNavigationItemActive(item, pathname);
        return (
          <Link
            key={item.href}
            to={item.href}
            aria-label={item.mobileLabel}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative z-10 flex h-11 min-w-11 grow shrink-0 basis-auto items-center justify-center overflow-hidden rounded-lg px-2 text-xs min-[360px]:text-sm font-medium text-muted-foreground transition-colors motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring',
              active && 'text-white',
            )}
          >
            <item.icon className="size-[22px] shrink-0" aria-hidden="true" />
            <span data-label aria-hidden="true" className="block w-0 overflow-hidden whitespace-nowrap opacity-0"><span className="inline-block">{item.mobileLabel}</span></span>
          </Link>
        );
      })}
      </div>
    </nav>
  );
}

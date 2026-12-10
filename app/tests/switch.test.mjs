import { after, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.Element = dom.window.Element;
globalThis.getComputedStyle = dom.window.getComputedStyle;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let reduced = false;
const listeners = new Set();
window.matchMedia = () => ({ get matches() { return reduced; }, addEventListener(_, fn) { listeners.add(fn); }, removeEventListener(_, fn) { listeners.delete(fn); } });
let time = 0, nextFrame = 0;
const frames = new Map();
Object.defineProperty(performance, 'now', { configurable: true, value: () => time });
globalThis.requestAnimationFrame = (fn) => { frames.set(++nextFrame, fn); return nextFrame; };
globalThis.cancelAnimationFrame = (id) => frames.delete(id);
const { createElement: h, act } = await import('react');
const { createRoot } = await import('react-dom/client');
const { Switch } = await import('@/components/ui/switch.tsx');
let root, container;
async function mount(props = {}) {
  container = document.createElement('div'); document.body.append(container);
  root = createRoot(container);
  await update(props);
  return container.querySelector('[role="switch"]');
}
async function update(props) {
  await act(async () => root.render(h('form', null, h(Switch, { 'aria-label': 'Relative question weights', ...props }))));
}
async function advance(ms) {
  await act(async () => {
    for (let n = 0; n < Math.ceil(ms / (1000 / 60)); n++) {
      time += 1000 / 60;
      const batch = [...frames.values()]; frames.clear();
      for (const fn of batch) fn(time);
    }
  });
}
const thumb = (track) => track.querySelector('[data-slot="switch-thumb"]');
afterEach(async () => {
  if (root) await act(async () => root.unmount());
  root = null; container?.remove(); frames.clear(); listeners.clear(); reduced = false;
});
after(() => dom.window.close());

test('switch stretches during travel, settles at both ends, and retains its accessible state', async () => {
  const track = await mount();
  assert.equal(track.getAttribute('aria-checked'), 'false');
  assert.equal(thumb(track).style.width, '26px');
  assert.equal(frames.size, 0);
  await act(async () => track.click());
  assert.equal(track.getAttribute('aria-checked'), 'true');
  await advance(60);
  assert.ok(parseFloat(thumb(track).style.width) > 26, 'knob grows as it moves');
  await advance(2000);
  assert.equal(thumb(track).style.width, '26px');
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
  assert.equal(frames.size, 0);
  await act(async () => track.click()); await advance(2000);
  assert.equal(track.getAttribute('aria-checked'), 'false');
  assert.equal(thumb(track).style.transform, 'translateX(0px)');
  assert.equal(frames.size, 0);
});

test('rejected controlled changes do not animate or change the input value', async () => {
  let changes = 0;
  const track = await mount({ checked: false, onCheckedChange: () => changes++ });
  await act(async () => track.click()); await advance(300);
  assert.equal(changes, 1);
  assert.equal(track.getAttribute('aria-checked'), 'false');
  assert.equal(thumb(track).style.transform, 'translateX(0px)');
  assert.equal(frames.size, 0);
  await update({ checked: true }); await advance(2000);
  assert.equal(track.getAttribute('aria-checked'), 'true');
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
});

test('disabled and read-only switches retain Base UI interaction guards', async () => {
  let changes = 0;
  const track = await mount({ disabled: true, onCheckedChange: () => changes++ });
  await act(async () => track.click());
  assert.equal(changes, 0);
  await update({ readOnly: true, onCheckedChange: () => changes++ });
  await act(async () => track.click());
  assert.equal(changes, 0);
  assert.equal(track.getAttribute('aria-checked'), 'false');
});

test('default checked state, keyboard input, form values and forwarded refs remain supported', async () => {
  const ref = { current: null };
  const track = await mount({ defaultChecked: true, name: 'relative', ref });
  assert.equal(ref.current, track);
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
  assert.equal(frames.size, 0, 'initial checked value does not animate');
  assert.equal(new window.FormData(container.querySelector('form')).get('relative'), 'on');
  await act(async () => track.click()); await advance(2000);
  assert.equal(new window.FormData(container.querySelector('form')).get('relative'), null);
  await act(async () => {
    track.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
    track.dispatchEvent(new window.KeyboardEvent('keyup', { key: ' ', code: 'Space', bubbles: true, cancelable: true }));
  });
  await advance(2000);
  assert.equal(track.getAttribute('aria-checked'), 'true');
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
});

test('rapid reversals settle correctly and reduced motion can change mid-animation', async () => {
  const track = await mount();
  await act(async () => track.click()); await advance(60);
  await act(async () => track.click()); await advance(60);
  reduced = true;
  await act(async () => { for (const fn of [...listeners]) fn(); });
  assert.equal(thumb(track).style.width, '26px');
  assert.equal(thumb(track).style.transform, 'translateX(0px)');
  assert.equal(frames.size, 0);
  await act(async () => track.click());
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
  assert.equal(frames.size, 0);
});

test('RTL and resized tracks keep the knob inside the measured rail', async () => {
  const track = await mount({ style: { direction: 'rtl' } });
  assert.equal(thumb(track).style.transform, 'translateX(20px)');
  Object.defineProperties(track, { clientWidth: { value: 64 }, clientHeight: { value: 36 } });
  await act(async () => window.dispatchEvent(new window.Event('resize')));
  assert.equal(thumb(track).style.width, '30px');
  assert.equal(thumb(track).style.transform, 'translateX(28px)');
  await act(async () => track.click()); await advance(2000);
  assert.equal(thumb(track).style.transform, 'translateX(0px)');
  await act(async () => track.click()); await advance(60);
  await act(async () => root.unmount()); root = null;
  assert.equal(frames.size, 0, 'unmount cancels the animation');
});

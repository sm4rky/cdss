// DesignBookmark tab-pill/tabs.js: each edge keeps its velocity on retarget.
// These component-specific values differ from the shared spring presets.
export const TAB_PILL_LEAD = { stiffness: 620, damping: 40 };
export const TAB_PILL_TRAIL = { stiffness: 170, damping: 19 };

export function createTabEdge(x: number) {
  return { x, target: x, velocity: 0, ...TAB_PILL_TRAIL };
}

export function targetTabEdges(
  start: ReturnType<typeof createTabEdge>,
  end: ReturnType<typeof createTabEdge>,
  position: number,
  size: number,
) {
  const forward = position + size / 2 > (start.target + end.target) / 2;
  Object.assign(start, forward ? TAB_PILL_TRAIL : TAB_PILL_LEAD, { target: position });
  Object.assign(end, forward ? TAB_PILL_LEAD : TAB_PILL_TRAIL, { target: position + size });
}

export function stepTabEdge(edge: ReturnType<typeof createTabEdge>, dt: number) {
  edge.velocity += (-edge.stiffness * (edge.x - edge.target) - edge.damping * edge.velocity) * dt;
  edge.x += edge.velocity * dt;
}

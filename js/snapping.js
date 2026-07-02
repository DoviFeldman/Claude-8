// Alignment snapping. Pure functions: canvas.js feeds in a proposed rect and
// draws the guide lines these return.

// Collect the vertical/horizontal lines worth snapping to: every other
// element's edges + center, plus the canvas edges and center.
export function buildSnapLines(page, canvasWidth, excludeIds) {
  const v = [0, canvasWidth / 2, canvasWidth];
  const h = [0, page.height / 2, page.height];
  for (const el of page.elements) {
    if (excludeIds.has(el.id)) continue;
    v.push(el.x, el.x + el.w / 2, el.x + el.w);
    h.push(el.y, el.y + el.h / 2, el.y + el.h);
  }
  return { v, h };
}

// Snap a moving rect. Returns the adjusted {x, y} plus guide lines to draw.
export function snapRect(rect, lines, threshold) {
  const xEdges = [rect.x, rect.x + rect.w / 2, rect.x + rect.w];
  const yEdges = [rect.y, rect.y + rect.h / 2, rect.y + rect.h];
  const sx = snapAxis(xEdges, lines.v, threshold);
  const sy = snapAxis(yEdges, lines.h, threshold);
  return {
    x: rect.x + sx.delta,
    y: rect.y + sy.delta,
    guides: [
      ...(sx.line !== null ? [{ axis: 'v', pos: sx.line }] : []),
      ...(sy.line !== null ? [{ axis: 'h', pos: sy.line }] : []),
    ],
  };
}

// Snap a single moving edge value (used during resize).
export function snapValue(value, lines, threshold) {
  const s = snapAxis([value], lines, threshold);
  return { value: value + s.delta, line: s.line };
}

function snapAxis(edges, lines, threshold) {
  let best = { delta: 0, line: null, dist: threshold };
  for (const edge of edges) {
    for (const line of lines) {
      const dist = Math.abs(line - edge);
      if (dist < best.dist) best = { delta: line - edge, line, dist };
    }
  }
  return best;
}

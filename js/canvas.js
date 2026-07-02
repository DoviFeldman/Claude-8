// Editor canvas: page rendering, selection, drag/resize/rotate interactions,
// snap guides, inline text editing.
import { on, emit } from './bus.js';
import * as state from './state.js';
import { renderElementNode, applyStyleProps, createElement, fillCss, isTextType } from './elements.js';
import { ensureFontLoaded } from './fonts.js';
import { buildSnapLines, snapRect, snapValue } from './snapping.js';

const MIN_SIZE = 12;
const DRAG_THRESHOLD = 3;

let workspace, scaleWrap, canvasEl, overlayEl;
let zoom = 1;
let selection = new Set();
let editingId = null;      // element currently in contenteditable mode
let interaction = null;    // active pointer gesture
let renderQueued = false;

function editorCtx() {
  const project = state.getProject();
  return {
    mode: 'editor',
    assets: project.assets,
    assetSrc: id => project.assets[id]?.dataUrl,
    pageHref: () => '#',
  };
}

export function initCanvas() {
  workspace = document.getElementById('workspace');
  scaleWrap = document.getElementById('canvas-scale');
  canvasEl = document.getElementById('canvas');
  overlayEl = document.getElementById('overlay');

  workspace.addEventListener('pointerdown', onPointerDown);
  workspace.addEventListener('dblclick', onDoubleClick);
  workspace.addEventListener('dragover', e => { e.preventDefault(); });
  workspace.addEventListener('drop', onDrop);

  on('project-changed', queueRender);
  on('project-replaced', () => { stopTextEdit(false); pruneSelection(); });
  on('page-changed', () => { stopTextEdit(false); setSelection([]); renderPage(); });

  renderPage();
  zoomToFit();
}

// ---------- rendering ----------

function queueRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderPage(); });
}

export function renderPage() {
  const page = state.getActivePage();
  const ctx = editorCtx();
  canvasEl.style.width = state.CANVAS_WIDTH + 'px';
  canvasEl.style.height = page.height + 'px';
  canvasEl.style.background = fillCss(page.background);
  overlayEl.style.width = state.CANVAS_WIDTH + 'px';
  overlayEl.style.height = page.height + 'px';
  canvasEl.textContent = '';
  page.elements.forEach((el, i) => {
    if (isTextType(el.type)) ensureFontLoaded(el.text.fontFamily);
    canvasEl.appendChild(renderElementNode(el, i, ctx));
  });
  scaleWrap.style.width = state.CANVAS_WIDTH * zoom + 'px';
  scaleWrap.style.height = page.height * zoom + 'px';
  pruneSelection();
  renderOverlay();
}

function liveUpdateElement(el) {
  const node = canvasEl.querySelector(`[data-id="${el.id}"]`);
  const index = state.getActivePage().elements.indexOf(el);
  if (node) applyStyleProps(node, el, index);
}

// ---------- zoom ----------

export function getZoom() { return zoom; }

export function setZoom(z) {
  zoom = Math.min(3, Math.max(0.15, z));
  canvasEl.style.transform = overlayEl.style.transform = `scale(${zoom})`;
  canvasEl.style.transformOrigin = overlayEl.style.transformOrigin = '0 0';
  overlayEl.style.setProperty('--uz', 1 / zoom);
  scaleWrap.style.width = state.CANVAS_WIDTH * zoom + 'px';
  scaleWrap.style.height = state.getActivePage().height * zoom + 'px';
  emit('zoom-changed', zoom);
}

export function zoomToFit() {
  setZoom(Math.min(1, (workspace.clientWidth - 96) / state.CANVAS_WIDTH));
}

function canvasPoint(e) {
  const rect = canvasEl.getBoundingClientRect();
  return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
}

// ---------- selection ----------

export function getSelection() { return [...selection]; }

export function selectedElements() {
  const page = state.getActivePage();
  return page.elements.filter(el => selection.has(el.id));
}

export function setSelection(ids) {
  selection = new Set(ids);
  renderOverlay();
  emit('selection-changed', getSelection());
}

function pruneSelection() {
  const page = state.getActivePage();
  const valid = new Set(page.elements.map(e => e.id));
  const next = [...selection].filter(id => valid.has(id));
  if (next.length !== selection.size) setSelection(next);
}

// ---------- overlay (selection boxes, handles, guides) ----------

const HANDLE_DIRS = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

function renderOverlay(guides = []) {
  overlayEl.textContent = '';
  const els = selectedElements();
  const single = els.length === 1;
  for (const el of els) {
    if (el.id === editingId) continue;
    const box = document.createElement('div');
    box.className = 'sel-box' + (el.locked ? ' locked' : '');
    box.style.left = el.x + 'px';
    box.style.top = el.y + 'px';
    box.style.width = el.w + 'px';
    box.style.height = el.h + 'px';
    if (el.rotation) box.style.transform = `rotate(${el.rotation}deg)`;
    if (single && !el.locked) {
      for (const dir of HANDLE_DIRS) {
        const h = document.createElement('div');
        h.className = `handle handle-${dir}`;
        h.dataset.dir = dir;
        box.appendChild(h);
      }
      const rot = document.createElement('div');
      rot.className = 'rotate-handle';
      rot.title = 'Drag to rotate';
      box.appendChild(rot);
    }
    overlayEl.appendChild(box);
  }
  for (const g of guides) {
    const line = document.createElement('div');
    line.className = g.axis === 'v' ? 'guide guide-v' : 'guide guide-h';
    if (g.axis === 'v') line.style.left = g.pos + 'px';
    else line.style.top = g.pos + 'px';
    overlayEl.appendChild(line);
  }
}

// ---------- pointer state machine ----------

function onPointerDown(e) {
  if (e.button !== 0) return;
  const target = e.target;
  if (target.isContentEditable || target.closest?.('[contenteditable="true"]')) return;

  if (editingId) stopTextEdit(true);

  if (target.classList.contains('rotate-handle')) {
    startRotate(e);
    return;
  }
  if (target.classList.contains('handle')) {
    startResize(e, target.dataset.dir);
    return;
  }

  const elNode = target.closest('.pc-el');
  if (elNode) {
    const id = elNode.dataset.id;
    // Double-click: handled here rather than in a dblclick listener because
    // setPointerCapture (from the first click's drag setup) retargets the
    // dblclick event to the workspace.
    if (e.detail >= 2) {
      activateElement(elNode);
      return;
    }
    if (e.shiftKey) {
      selection.has(id) ? selection.delete(id) : selection.add(id);
      setSelection([...selection]);
    } else if (!selection.has(id)) {
      setSelection([id]);
    }
    startDrag(e);
    return;
  }
  setSelection([]);
}

function beginInteraction(e, data) {
  interaction = { startX: e.clientX, startY: e.clientY, moved: false, snapshotTaken: false, ...data };
  workspace.setPointerCapture(e.pointerId);
  workspace.addEventListener('pointermove', onPointerMove);
  workspace.addEventListener('pointerup', onPointerUp);
  workspace.addEventListener('pointercancel', onPointerUp);
}

function ensureSnapshot() {
  if (!interaction.snapshotTaken) {
    interaction.snapshotTaken = true;
    state.pushSnapshot();
  }
}

function startDrag(e) {
  const els = selectedElements().filter(el => !el.locked);
  if (!els.length) return;
  beginInteraction(e, {
    mode: 'drag',
    els,
    starts: els.map(el => ({ el, x: el.x, y: el.y })),
  });
}

function startResize(e, dir) {
  const el = selectedElements()[0];
  if (!el || el.locked) return;
  beginInteraction(e, {
    mode: 'resize', el, dir,
    start: { x: el.x, y: el.y, w: el.w, h: el.h, rotation: el.rotation },
  });
}

function startRotate(e) {
  const el = selectedElements()[0];
  if (!el || el.locked) return;
  const cx = el.x + el.w / 2, cy = el.y + el.h / 2;
  const p = canvasPoint(e);
  beginInteraction(e, {
    mode: 'rotate', el,
    center: { x: cx, y: cy },
    grabAngle: Math.atan2(p.y - cy, p.x - cx) * 180 / Math.PI,
    startRotation: el.rotation,
  });
}

function onPointerMove(e) {
  if (!interaction) return;
  const dx = (e.clientX - interaction.startX) / zoom;
  const dy = (e.clientY - interaction.startY) / zoom;
  if (!interaction.moved && Math.hypot(dx * zoom, dy * zoom) < DRAG_THRESHOLD) return;
  interaction.moved = true;
  ensureSnapshot();

  if (interaction.mode === 'drag') moveDrag(dx, dy, e);
  else if (interaction.mode === 'resize') moveResize(dx, dy, e);
  else if (interaction.mode === 'rotate') moveRotate(e);
}

function moveDrag(dx, dy, e) {
  const { els, starts } = interaction;
  // Union bounding box of the dragged elements, used for snapping.
  let bx = Infinity, by = Infinity, br = -Infinity, bb = -Infinity;
  for (const s of starts) {
    bx = Math.min(bx, s.x + dx); by = Math.min(by, s.y + dy);
    br = Math.max(br, s.x + dx + s.el.w); bb = Math.max(bb, s.y + dy + s.el.h);
  }
  let guides = [];
  let adjX = 0, adjY = 0;
  if (!e.altKey) {  // hold Alt to move freely without snapping
    const page = state.getActivePage();
    const lines = buildSnapLines(page, state.CANVAS_WIDTH, new Set(els.map(el => el.id)));
    const snapped = snapRect({ x: bx, y: by, w: br - bx, h: bb - by }, lines, 6 / zoom);
    adjX = snapped.x - bx; adjY = snapped.y - by;
    guides = snapped.guides;
  }
  for (const s of starts) {
    s.el.x = Math.round(s.x + dx + adjX);
    s.el.y = Math.round(s.y + dy + adjY);
    liveUpdateElement(s.el);
  }
  renderOverlay(guides);
}

function rotateVec(x, y, deg) {
  const r = deg * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: x * c - y * s, y: x * s + y * c };
}

function moveResize(dx, dy, e) {
  const { el, dir, start } = interaction;
  // Work in the element's local (rotated) frame so handles feel natural.
  const local = rotateVec(dx, dy, -start.rotation);
  let w = start.w, h = start.h, offX = 0, offY = 0;

  if (dir.includes('e')) w = start.w + local.x;
  if (dir.includes('s')) h = start.h + local.y;
  if (dir.includes('w')) { w = start.w - local.x; offX = local.x; }
  if (dir.includes('n')) { h = start.h - local.y; offY = local.y; }

  if (e.shiftKey && dir.length === 2) {
    const ratio = start.w / start.h;
    if (w / h > ratio) w = h * ratio; else h = w / ratio;
    if (dir.includes('w')) offX = start.w - w;
    if (dir.includes('n')) offY = start.h - h;
  }

  w = Math.max(MIN_SIZE, w);
  h = Math.max(el.type === 'line' || el.type === 'divider' ? 1 : MIN_SIZE, h);
  if (dir.includes('w')) offX = start.w - w;
  if (dir.includes('n')) offY = start.h - h;

  let guides = [];
  if (!start.rotation) {
    let x = start.x + offX, y = start.y + offY;
    // Snap the moving edges only.
    const page = state.getActivePage();
    const lines = buildSnapLines(page, state.CANVAS_WIDTH, new Set([el.id]));
    const t = 6 / zoom;
    if (dir.includes('e')) {
      const s = snapValue(x + w, lines.v, t);
      if (s.line !== null) { w = s.value - x; guides.push({ axis: 'v', pos: s.line }); }
    }
    if (dir.includes('w')) {
      const s = snapValue(x, lines.v, t);
      if (s.line !== null) { w += x - s.value; x = s.value; guides.push({ axis: 'v', pos: s.line }); }
    }
    if (dir.includes('s')) {
      const s = snapValue(y + h, lines.h, t);
      if (s.line !== null) { h = s.value - y; guides.push({ axis: 'h', pos: s.line }); }
    }
    if (dir.includes('n')) {
      const s = snapValue(y, lines.h, t);
      if (s.line !== null) { h += y - s.value; y = s.value; guides.push({ axis: 'h', pos: s.line }); }
    }
    el.x = Math.round(x); el.y = Math.round(y);
  } else {
    // Keep the anchor (opposite corner/edge) fixed in canvas space.
    const c0 = { x: start.x + start.w / 2, y: start.y + start.h / 2 };
    const anchorLocal = { x: anchorFactor(dir, 'x') * start.w / 2, y: anchorFactor(dir, 'y') * start.h / 2 };
    const anchorWorld = addVec(c0, rotateVec(anchorLocal.x, anchorLocal.y, start.rotation));
    const newAnchorLocal = { x: anchorFactor(dir, 'x') * w / 2, y: anchorFactor(dir, 'y') * h / 2 };
    const c1 = subVec(anchorWorld, rotateVec(newAnchorLocal.x, newAnchorLocal.y, start.rotation));
    el.x = Math.round(c1.x - w / 2); el.y = Math.round(c1.y - h / 2);
  }
  el.w = Math.round(w); el.h = Math.round(h);
  refreshNode(el);
  renderOverlay(guides);
}

function anchorFactor(dir, axis) {
  // The anchor is the opposite side of the handle being dragged.
  if (axis === 'x') return dir.includes('e') ? -1 : dir.includes('w') ? 1 : 0;
  return dir.includes('s') ? -1 : dir.includes('n') ? 1 : 0;
}

const addVec = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
const subVec = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });

function moveRotate(e) {
  const { el, center, grabAngle, startRotation } = interaction;
  const p = canvasPoint(e);
  const angle = Math.atan2(p.y - center.y, p.x - center.x) * 180 / Math.PI;
  let rot = (startRotation + angle - grabAngle) % 360;
  if (rot < 0) rot += 360;
  const snapTo = Math.round(rot / 15) * 15;
  if (Math.abs(rot - snapTo) < 4 && !e.altKey) rot = snapTo % 360;
  el.rotation = Math.round(rot * 10) / 10;
  refreshNode(el);
  renderOverlay();
}

// Re-render an element node fully (needed when SVG innerHTML depends on size).
function refreshNode(el) {
  const node = canvasEl.querySelector(`[data-id="${el.id}"]`);
  if (!node) return;
  const index = state.getActivePage().elements.indexOf(el);
  node.replaceWith(renderElementNode(el, index, editorCtx()));
}

function onPointerUp(e) {
  workspace.removeEventListener('pointermove', onPointerMove);
  workspace.removeEventListener('pointerup', onPointerUp);
  workspace.removeEventListener('pointercancel', onPointerUp);
  if (interaction?.moved) {
    state.mutate(() => {});   // commit: notify listeners + autosave
  } else {
    renderOverlay();
  }
  interaction = null;
}

// ---------- drag & drop from the sidebar ----------

function onDrop(e) {
  e.preventDefault();
  const elType = e.dataTransfer.getData('application/x-pc-element');
  const assetId = e.dataTransfer.getData('application/x-pc-asset');
  const p = canvasPoint(e);
  if (elType) addElement(elType, p);
  else if (assetId) addImageElement(assetId, p);
}

// ---------- element operations ----------

function visibleCenter() {
  const rect = canvasEl.getBoundingClientRect();
  const wsRect = workspace.getBoundingClientRect();
  const cx = (Math.min(rect.right, wsRect.right) + Math.max(rect.left, wsRect.left)) / 2;
  const cy = (Math.min(rect.bottom, wsRect.bottom) + Math.max(rect.top, wsRect.top)) / 2;
  return { x: (cx - rect.left) / zoom, y: (cy - rect.top) / zoom };
}

export function addElement(type, at) {
  const el = createElement(type);
  placeAt(el, at);
  state.pushSnapshot();
  state.mutate(() => state.getActivePage().elements.push(el));
  setSelection([el.id]);
  return el;
}

export function addImageElement(assetId, at, size) {
  const el = createElement('image', { assetId });
  if (size) { el.w = size.w; el.h = size.h; }
  placeAt(el, at);
  state.pushSnapshot();
  state.mutate(() => state.getActivePage().elements.push(el));
  setSelection([el.id]);
  return el;
}

function placeAt(el, at) {
  const page = state.getActivePage();
  const c = at || visibleCenter();
  el.x = Math.round(Math.min(Math.max(c.x - el.w / 2, 0), state.CANVAS_WIDTH - el.w));
  el.y = Math.round(Math.max(c.y - el.h / 2, 0));
  if (el.type === 'divider') el.x = 40;
  void page;
}

export function deleteSelection() {
  if (!selection.size) return;
  state.pushSnapshot();
  state.mutate(p => {
    const page = state.getActivePage();
    page.elements = page.elements.filter(el => !selection.has(el.id));
    void p;
  });
  setSelection([]);
}

export function duplicateSelection() {
  const els = selectedElements();
  if (!els.length) return;
  state.pushSnapshot();
  const copies = els.map(el => {
    const copy = structuredClone(el);
    copy.id = state.newId('el');
    copy.x += 16; copy.y += 16;
    return copy;
  });
  state.mutate(() => state.getActivePage().elements.push(...copies));
  setSelection(copies.map(c => c.id));
}

export function nudgeSelection(dx, dy) {
  const els = selectedElements().filter(el => !el.locked);
  if (!els.length) return;
  state.pushSnapshotOnce();
  state.mutate(() => els.forEach(el => { el.x += dx; el.y += dy; }));
}

export function reorderSelection(cmd) {
  const ids = selection;
  if (!ids.size) return;
  state.pushSnapshot();
  state.mutate(() => {
    const page = state.getActivePage();
    const els = page.elements;
    const idx = els.map((el, i) => ids.has(el.id) ? i : -1).filter(i => i >= 0);
    if (cmd === 'forward') {
      for (let k = idx.length - 1; k >= 0; k--) {
        const i = idx[k];
        if (i < els.length - 1 && !ids.has(els[i + 1].id)) [els[i], els[i + 1]] = [els[i + 1], els[i]];
      }
    } else if (cmd === 'backward') {
      for (const i of idx) {
        if (i > 0 && !ids.has(els[i - 1].id)) [els[i], els[i - 1]] = [els[i - 1], els[i]];
      }
    } else if (cmd === 'front') {
      const moved = els.filter(el => ids.has(el.id));
      page.elements = [...els.filter(el => !ids.has(el.id)), ...moved];
    } else if (cmd === 'back') {
      const moved = els.filter(el => ids.has(el.id));
      page.elements = [...moved, ...els.filter(el => !ids.has(el.id))];
    }
  });
}

// ---------- inline text editing ----------

function onDoubleClick(e) {
  // Fallback path (e.g. dblclick without a preceding captured pointerdown).
  if (editingId) return;
  const node = document.elementFromPoint(e.clientX, e.clientY)?.closest('.pc-el');
  if (node) activateElement(node);
}

function activateElement(node) {
  const el = state.findElement(node.dataset.id);
  if (!el) return;
  if (isTextType(el.type)) startTextEdit(node, el);
  else if (el.type === 'image') emit('image-replace-request', el.id);
}

function startTextEdit(node, el) {
  if (editingId) stopTextEdit(true);
  editingId = el.id;
  const target = el.type === 'button' ? node.querySelector('span') : node;
  target.contentEditable = 'true';
  node.classList.add('editing');
  target.focus();
  document.getSelection().selectAllChildren(target);
  target.addEventListener('blur', onEditBlur);
  target.addEventListener('keydown', onEditKey);
  renderOverlay();
}

function onEditBlur() { stopTextEdit(true); }

function onEditKey(e) {
  e.stopPropagation();   // keep global shortcuts (Delete, Ctrl+Z…) out of typing
  if (e.key === 'Escape') { e.preventDefault(); stopTextEdit(true); }
}

export function stopTextEdit(commit) {
  if (!editingId) return;
  const node = canvasEl.querySelector(`[data-id="${editingId}"]`);
  const el = state.findElement(editingId);
  editingId = null;
  if (!node || !el) return;
  const target = node.querySelector('[contenteditable="true"]') ||
    (node.isContentEditable || node.getAttribute('contenteditable') === 'true' ? node : null);
  if (target) {
    target.removeEventListener('blur', onEditBlur);
    target.removeEventListener('keydown', onEditKey);
    const text = target.innerText.replace(/\n$/, '');
    target.removeAttribute('contenteditable');
    if (commit && text !== el.text.content) {
      state.pushSnapshot();
      state.mutate(() => { el.text.content = text; });
    }
  }
  node.classList.remove('editing');
  queueRender();
}

export function isEditingText() { return editingId !== null; }
